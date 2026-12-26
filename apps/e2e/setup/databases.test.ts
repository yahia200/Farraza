import { describe, expect, it, vi } from 'vitest';
import { prisma, psql, run } from '../../../scripts/local-db.mjs';
import { applyContract, dumpDatabase, recreateEmptyDatabase, restoreDatabase, upgradeDatabase } from './databases.ts';

// Nothing here may reach a database, also when a refusal is broken on purpose.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({ ...(await original<object>()), prisma: vi.fn(), psql: vi.fn(), run: vi.fn() }));

describe('a database that is not an E2E one', () => {
  it.each([
    ['emptied', recreateEmptyDatabase],
    ['built', applyContract],
    ['upgraded', upgradeDatabase],
    ['dumped', dumpDatabase],
    ['restored', (name: string) => restoreDatabase(name, 'SELECT 1')],
  ])('is not %s', (_, action) => {
    for (const name of ['hiring', 'postgres', 'my_farraza_e2e', '']) expect(() => action(name)).toThrow(/not an E2E name/);
    for (const call of [prisma, psql, run]) expect(call).not.toHaveBeenCalled();
  });
});
