/** The local Postgres container and apps/api's Prisma CLI, for scripts that build a database of their own. */
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { devNull } from 'node:os';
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
 * The same without holding up this process, for whatever may take more than a moment: timers go on.
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').SpawnOptions & { input?: string }} [options]
 * @returns {Promise<string>}
 */
export async function runAsync(command, args, { input, ...options } = {}) {
  const child = spawn(command, args, { stdio: 'pipe', ...options });
  let stdout = '';
  let stderr = '';
  child.stdout?.setEncoding('utf8').on('data', (text) => (stdout += text));
  child.stderr?.setEncoding('utf8').on('data', (text) => (stderr += text));
  // A program that ends before it has read everything says why itself.
  child.stdin?.on('error', () => {}).end(input);
  const [code, signal] = await once(child, 'close');
  if (code !== 0) throw new Error(`Command failed: ${[command, ...args].join(' ')}\n${stderr || `It ended with ${signal ?? `exit code ${code}`}.`}`);
  return stdout;
}

/**
 * Runs apps/api's own Prisma CLI with node, which avoids pnpm's .cmd wrapper on Windows.
 *
 * Its config file imports `dotenv/config`, which would load apps/api/.env. A database is only ever named
 * by `--db` here, so nothing from that file may get in. An empty path would not do: dotenv then takes the
 * default one. `DOTENV_PATH` goes before the older `DOTENV_CONFIG_PATH`
 * (apps/api/node_modules/dotenv/README.md, "Environment defaults").
 * @param {string[]} args
 * @param {import('node:child_process').SpawnOptions} [options]
 */
export function prisma(args, { env = process.env, ...options } = {}) {
  const manifest = createRequire(join(API_DIR, 'package.json')).resolve('prisma/package.json');
  const { bin } = createRequire(manifest)(manifest);
  const script = join(dirname(manifest), typeof bin === 'string' ? bin : bin.prisma);
  return runAsync(process.execPath, [script, ...args], { cwd: API_DIR, ...options, env: { ...env, DOTENV_PATH: devNull } });
}

/** Found by its port, not by Compose project: the project name differs in a git worktree. */
export function container() {
  const name = run('docker', ['ps', '--filter', 'publish=5432', '--format', '{{.Names}}']).trim().split('\n')[0];
  if (!name) throw new Error('No Postgres container on port 5432. Start it from the main checkout: docker compose up -d db');
  return name;
}

/** @param {string} database */
const psqlArgs = (database) => ['exec', '-i', container(), 'psql', '-U', 'hiring', '-d', database, '-v', 'ON_ERROR_STOP=1', '-qAt'];

/**
 * @param {string} database
 * @param {string} sql
 */
export const psql = (database, sql) => run('docker', psqlArgs(database), { input: sql }).trim();

/**
 * For SQL that may take more than a moment, such as a whole dump.
 * @param {string} database
 * @param {string} sql
 */
export const psqlAsync = async (database, sql) => (await runAsync('docker', psqlArgs(database), { input: sql })).trim();
