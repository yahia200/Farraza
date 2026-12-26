import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { container, prisma, psql, psqlAsync, run, runAsync } from '../../../scripts/local-db.mjs';
import { applyContract, dumpDatabase, recreateEmptyDatabase, restoreDatabase, upgradeDatabase } from './databases.ts';
import { takeLock } from './lock.ts';

// Nothing here may reach a database, also when a refusal is broken on purpose.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({
  ...(await original<object>()),
  container: vi.fn(),
  prisma: vi.fn(),
  psql: vi.fn(),
  psqlAsync: vi.fn(),
  run: vi.fn(),
  runAsync: vi.fn(),
}));

const expectNothingRan = () => {
  for (const call of [container, prisma, psql, psqlAsync, run, runAsync]) expect(call).not.toHaveBeenCalled();
};

const ACTIONS: [string, (name: string) => Promise<unknown>][] = [
  ['emptied', recreateEmptyDatabase],
  ['built', applyContract],
  ['upgraded', upgradeDatabase],
  ['dumped', dumpDatabase],
  ['restored', (name) => restoreDatabase(name, 'SELECT 1')],
];

describe('a database that is not an E2E one', () => {
  it.each(ACTIONS)('is not %s', async (_, action) => {
    for (const name of ['hiring', 'postgres', 'my_farraza_e2e', '']) await expect(action(name)).rejects.toThrow(/not an E2E name/);
    expectNothingRan();
  });
});

describe('the database of a run that has lost its lock', () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'farraza-e2e-lock-'));
    const file = join(folder, 'lock.json');
    takeLock(file);
    writeFileSync(file, JSON.stringify({ pid: process.pid + 1, startedAt: '2026-12-26T10:00:00.000Z', checkout: 'D:/other' }));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it.each(ACTIONS)('is not %s', async (_, action) => {
    await expect(action('farraza_e2e')).rejects.toThrow(/lost its lock/);
    expectNothingRan();
  });
});
