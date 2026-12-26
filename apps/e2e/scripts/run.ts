/**
 * `pnpm e2e`: prepares the E2E databases and buckets, builds both apps, runs Playwright (which starts
 * and stops the servers), and stops the containers it started.
 *
 *   pnpm e2e [--no-build] [arguments for `playwright test`, such as --grep "@smoke" or --repeat-each=10]
 *
 * Exits with 75 when another run holds the lock, so a caller can wait and try again.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT } from '../../../scripts/local-db.mjs';
import { prepareBuckets } from '../setup/buckets.ts';
import { assertDockerIsRunning, startMissingContainers } from '../setup/containers.ts';
import { applyContract, recreateEmptyDatabase } from '../setup/databases.ts';
import { LOCK_HELD_EXIT_CODE, LockHeldError, takeLock } from '../setup/lock.ts';
import { isPortInUse, waitUntil } from '../setup/ports.ts';
import { RUN_PID_VARIABLE } from '../setup/run-lifetime.ts';
import { API_URL, assertSettingsAreSafe, DATABASE, EMBEDDER_URL, PROXY_URL, QUEUE_DATABASE, WEB_URL, webEnv } from '../setup/settings.ts';
import { sharedFolder } from '../setup/shared-folder.ts';

const E2E_DIR = join(ROOT, 'apps/e2e');
const DEV_API_PORT = 3001;
const PLAYWRIGHT = createRequire(import.meta.url).resolve('@playwright/test/cli');

const args = process.argv.slice(2);
const build = !args.includes('--no-build');
const playwrightArgs = args.filter((arg) => arg !== '--no-build');

// Ctrl+C reaches the running step too. This process goes on just long enough to stop and release things.
let interrupted = false;
process.on('SIGINT', () => (interrupted = true));

async function step<T>(title: string, action: () => T | Promise<T>): Promise<T> {
  if (interrupted) throw new Error('Interrupted.');
  const started = Date.now();
  console.log(`> ${title}`);
  const result = await action();
  console.log(`  ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return result;
}

/** Runs a Node program with its output shown. Returns its exit code. */
async function runShown(script: string, scriptArgs: string[], cwd: string, env: Record<string, string> = {}): Promise<number> {
  const child = spawn(process.execPath, [script, ...scriptArgs], { cwd, env: { ...process.env, ...env }, stdio: 'inherit' });
  await once(child, 'exit');
  return child.exitCode ?? 1;
}

async function check(): Promise<void> {
  assertSettingsAreSafe();
  assertDockerIsRunning();
  // Building the API empties apps/api/dist, which a running dev API uses.
  if (await isPortInUse(DEV_API_PORT)) {
    throw new Error(`Something is running on port ${DEV_API_PORT}, probably the dev API. Stop \`pnpm dev\`, then try again.`);
  }
  for (const url of [WEB_URL, API_URL, PROXY_URL, EMBEDDER_URL]) {
    const port = Number(new URL(url).port);
    // The servers of a killed run end by themselves within a second.
    await waitUntil(`port ${port} is still in use by another program`, async () => !(await isPortInUse(port)), 10_000);
  }
}

async function buildApps(): Promise<void> {
  const turbo = join(ROOT, 'node_modules/turbo/bin/turbo');
  const code = await runShown(turbo, ['run', 'build', '--filter=api', '--filter=web', '--ui=stream', '--output-logs=errors-only'], ROOT, webEnv);
  if (code !== 0) throw new Error('The build failed.');
}

function assertAppsAreBuilt(): void {
  for (const file of ['apps/api/dist/main.js', 'apps/web/.next/BUILD_ID']) {
    if (!existsSync(join(ROOT, file))) throw new Error(`${file} is missing. Run once without --no-build.`);
  }
}

/**
 * `next start` keeps the pages it renders here and serves them again after a restart. `next build` empties
 * it, but a build that comes from Turborepo's cache doesn't, and then pages of an older build show up.
 */
function forgetRenderedPages(): void {
  rmSync(join(ROOT, 'apps/web/.next/server/route-cache'), { recursive: true, force: true });
}

async function main(): Promise<number> {
  takeLock();
  await step('Checks', check);
  const stopContainers = await step('Containers', startMissingContainers);
  try {
    await step('Databases', () => {
      recreateEmptyDatabase(DATABASE);
      applyContract(DATABASE);
      recreateEmptyDatabase(QUEUE_DATABASE);
    });
    await step('Buckets', prepareBuckets);
    if (build) await step('Build', buildApps);
    else assertAppsAreBuilt();
    forgetRenderedPages();
    // Does nothing when this version's Chromium is there. https://playwright.dev/docs/browsers
    await step('Browser', async () => {
      const code = await runShown(PLAYWRIGHT, ['install', '--no-remove', 'chromium'], E2E_DIR);
      if (code !== 0) throw new Error("Playwright's Chromium could not be installed. The first run needs an internet connection.");
    });
    const code = await step('Tests', () => runShown(PLAYWRIGHT, ['test', ...playwrightArgs], E2E_DIR, { [RUN_PID_VARIABLE]: String(process.pid) }));
    if (code !== 0) {
      console.error(`\nFailed. Results, traces and screenshots: ${join(E2E_DIR, 'test-results')}\nServer logs: ${join(sharedFolder(), 'logs')}`);
    }
    return code;
  } finally {
    stopContainers();
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`\npnpm e2e stopped: ${(error as Error).message}`);
  process.exitCode = error instanceof LockHeldError ? LOCK_HELD_EXIT_CODE : 1;
}
