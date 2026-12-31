import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { psql } from '../../../scripts/local-db.mjs';
import { versionsWithVectors } from './stored-vectors.ts';

// Nothing here may reach a database.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({ ...(await original<object>()), psql: vi.fn() }));

describe('versionsWithVectors', () => {
  beforeEach(() => vi.mocked(psql).mockReset());

  it.each(["' OR true --", '', 'not-a-uuid'])('refuses "%s" as a Job id', (id) => {
    expect(() => versionsWithVectors({ id })).toThrow(/not a Job id/);
    expect(psql).not.toHaveBeenCalled();
  });

  it.each([
    ['', []],
    ['2', [2]],
    ['2\n10', [2, 10]],
  ])('reads %j from farraza_e2e as %j', (rows, versions) => {
    const id = randomUUID();
    vi.mocked(psql).mockReturnValue(rows);
    expect(versionsWithVectors({ id })).toEqual(versions);
    expect(psql).toHaveBeenCalledExactlyOnceWith('farraza_e2e', expect.stringContaining(id));
  });
});
