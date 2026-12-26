/** The local Postgres container and apps/api's Prisma CLI, for scripts that build a database of their own. */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const API_DIR = join(ROOT, 'apps/api/');

/**
 * The local credentials in docker-compose.yml.
 * @param {string} name
 */
export const dbUrl = (name) => `postgres://hiring:hiring@localhost:5432/${name}`;

/**
 * Runs a program and returns its stdout. Its stderr is shown only when it fails.
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').ExecFileSyncOptions} [options]
 * @returns {string}
 */
export function run(command, args, options = {}) {
  return String(execFileSync(command, args, { maxBuffer: 2 ** 30, stdio: 'pipe', ...options, encoding: 'utf8' }));
}

/**
 * Runs apps/api's own Prisma CLI with node, which avoids pnpm's .cmd wrapper on Windows.
 * @param {string[]} args
 * @param {import('node:child_process').ExecFileSyncOptions} [options]
 */
export function prisma(args, options = {}) {
  const manifest = createRequire(join(API_DIR, 'package.json')).resolve('prisma/package.json');
  const { bin } = createRequire(manifest)(manifest);
  const script = join(dirname(manifest), typeof bin === 'string' ? bin : bin.prisma);
  return run(process.execPath, [script, ...args], { cwd: API_DIR, ...options });
}

/** Found by its port, not by Compose project: the project name differs in a git worktree. */
export function container() {
  const name = run('docker', ['ps', '--filter', 'publish=5432', '--format', '{{.Names}}']).trim().split('\n')[0];
  if (!name) throw new Error('No Postgres container on port 5432. Start it from the main checkout: docker compose up -d db');
  return name;
}

/**
 * @param {string} database
 * @param {string} sql
 */
export function psql(database, sql) {
  const args = ['exec', '-i', container(), 'psql', '-U', 'hiring', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'];
  return run('docker', args, { input: sql }).trim();
}
