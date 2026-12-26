/** Postgres, RustFS and Mailpit. They are found by port: the Compose project name differs in a git worktree. */
import { basename, dirname, join } from 'node:path';
import { container, ROOT, run } from '../../../scripts/local-db.mjs';
import { waitUntil } from './ports.ts';
import { MAILPIT_URL, STORAGE } from './settings.ts';
import { sharedFolder } from './shared-folder.ts';

const SERVICES = [
  { name: 'db', port: 5432 },
  { name: 'rustfs', port: 9000 },
  { name: 'mailpit', port: Number(new URL(MAILPIT_URL).port) },
];

export function assertDockerIsRunning(): void {
  try {
    run('docker', ['ps', '--quiet']);
  } catch (error) {
    throw new Error(`Docker isn't running, or doesn't answer. Start Docker Desktop, then try again.\n${(error as Error).message}`);
  }
}

/**
 * Under the main checkout's project name, so a run from a worktree uses the same containers and data
 * volumes. https://docs.docker.com/compose/how-tos/project-name/
 */
function compose(...args: string[]): string {
  const project = basename(dirname(sharedFolder())).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return run('docker', ['compose', '--file', join(ROOT, 'docker-compose.yml'), '--project-name', project, ...args]);
}

/** Asks Docker, not the port: Docker Desktop keeps a port open for a moment after its container has stopped. */
const isPublished = (port: number) => run('docker', ['ps', '--quiet', '--filter', `publish=${port}`]).trim() !== '';

/** Starts the containers that aren't running yet. Returns a function that stops those again. */
export async function startMissingContainers(): Promise<() => void> {
  const missing = SERVICES.filter(({ port }) => !isPublished(port)).map(({ name }) => name);
  // Naming a service also turns its profile on: https://docs.docker.com/compose/how-tos/profiles/
  if (missing.length) compose('up', '--detach', '--no-recreate', ...missing);
  const stop = () => {
    if (missing.length) compose('stop', ...missing);
  };
  try {
    // Over TCP: while a new volume is being prepared, Postgres answers on its socket only.
    await waitUntil('Postgres is not ready', async () => succeeds(() => run('docker', ['exec', container(), 'pg_isready', '-h', '127.0.0.1'])));
    await waitUntil(`RustFS doesn't answer on ${STORAGE.endpoint}`, () => answers(STORAGE.endpoint));
    await waitUntil(`Mailpit doesn't answer on ${MAILPIT_URL}`, () => answers(`${MAILPIT_URL}/api/v1/info`));
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}

/** Any HTTP answer: RustFS refuses an unsigned request with 403. */
const answers = (url: string) => fetch(url, { signal: AbortSignal.timeout(2_000) }).then(() => true, () => false);

function succeeds(action: () => unknown): boolean {
  try {
    action();
    return true;
  } catch {
    return false;
  }
}
