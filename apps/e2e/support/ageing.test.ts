import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { psql } from '../../../scripts/local-db.mjs';
import { makeJobOlder } from './ageing.ts';

// Nothing here may reach a database, also when the guard is broken on purpose.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({ ...(await original<object>()), psql: vi.fn() }));

describe('makeJobOlder', () => {
  beforeEach(() => vi.mocked(psql).mockReset());

  it.each(['hiring', 'postgres', 'farraza_e2e_queue', 'farraza_e2e_copy', ''])('refuses the database "%s"', (database) => {
    expect(() => makeJobOlder({ id: randomUUID() }, { days: 14 }, database)).toThrow(/only changes farraza_e2e/);
    expect(psql).not.toHaveBeenCalled();
  });

  it.each(["' OR true --", '', 'not-a-uuid'])('refuses "%s" as a Job id', (id) => {
    expect(() => makeJobOlder({ id }, { days: 14 })).toThrow(/not a Job id/);
    expect(psql).not.toHaveBeenCalled();
  });

  it.each([{ days: 0 }, { days: -1 }, { hours: 0.5 }, { days: Number.NaN }, { days: '1' as unknown as number }])('refuses the age %j', (age) => {
    expect(() => makeJobOlder({ id: randomUUID() }, age)).toThrow(/whole hours/);
    expect(psql).not.toHaveBeenCalled();
  });

  it('says so when there is no such Job', () => {
    vi.mocked(psql).mockReturnValue('');
    expect(() => makeJobOlder({ id: randomUUID() }, { days: 14 })).toThrow(/no such Job/);
  });

  it('writes to farraza_e2e', () => {
    const id = randomUUID();
    vi.mocked(psql).mockReturnValue(id);
    makeJobOlder({ id }, { days: 13, hours: 23 });
    expect(psql).toHaveBeenCalledExactlyOnceWith('farraza_e2e', expect.stringContaining('335'));
  });
});
