import type { StdioOptions } from 'node:child_process';
import { container, dbUrl, prisma, psqlAsync, runAsync } from '../../../scripts/local-db.mjs';
import { assertE2eName, assertLocalhost } from './guard.ts';
import { assertLockHeld } from './lock.ts';

/** Before every command, not once: another run can take the lock while a slow one works. */
function assertOurs(name: string): void {
  assertE2eName(name);
  assertLockHeld();
}

function e2eDatabaseUrl(name: string): string {
  assertOurs(name);
  const url = dbUrl(name);
  assertLocalhost(url);
  return url;
}

export async function recreateEmptyDatabase(name: string): Promise<void> {
  assertOurs(name);
  await psqlAsync('postgres', `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await psqlAsync('postgres', `CREATE DATABASE ${name}`);
}

/** The schema of this checkout's contract, or of the one behind another Prisma config file, on an empty database. */
export async function applyContract(name: string, configFile?: string): Promise<void> {
  const config = configFile ? ['--config', configFile] : [];
  // --no-advance-ref: a throwaway database must not move the refs in apps/api/migrations.
  await prisma(['db', 'update', '--db', e2eDatabaseUrl(name), '--no-advance-ref', '--yes', ...config]);
}

/** Prisma writes the plan and its questions to stderr. */
const SHOWN: StdioOptions = ['ignore', 'inherit', 'inherit'];

/**
 * Brings a database with rows to this checkout's contract, with Prisma's plan and answers on screen.
 * Throws when the change would lose data, or would leave invented values in old rows.
 */
export async function upgradeDatabase(name: string): Promise<void> {
  const update = () => ['db', 'update', '--db', e2eDatabaseUrl(name), '--no-advance-ref'];
  await prisma([...update(), '--dry-run'], { stdio: SHOWN });
  // Prisma gives old rows '' or 0 in a new required column, and only warns about it.
  const { result } = JSON.parse(await prisma([...update(), '--dry-run', '--json'])) as { result: { temporaryValues: { field: string; value: string }[] } };
  if (result.temporaryValues.length) {
    const fields = result.temporaryValues.map(({ field, value }) => `${field} (${value})`).join(', ');
    throw new Error(`a new required column has no default, so existing rows would get an invented value: ${fields}. Nothing was changed.`);
  }
  const consented = [...update(), '--yes', '--no-interactive'];
  try {
    // --yes answers no question about losing data (.claude/skills/prisma-8/references/migrations.md, CLI.CONSENT_REQUIRED).
    await prisma(consented, { stdio: SHOWN });
  } catch {
    throw new Error("Prisma did not apply the upgrade. Its question or error is above. This run never answers a question about losing data.");
  }
  await prisma(['db', 'verify', '--db', e2eDatabaseUrl(name)]);
}

/** All of it as SQL, Prisma's own records included. */
export async function dumpDatabase(name: string): Promise<string> {
  assertOurs(name);
  return runAsync('docker', ['exec', container(), 'pg_dump', '-U', 'hiring', '-d', name]);
}

export async function restoreDatabase(name: string, dump: string): Promise<void> {
  await recreateEmptyDatabase(name);
  assertOurs(name);
  await psqlAsync(name, dump);
}
