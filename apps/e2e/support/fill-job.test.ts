import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { psql } from '../../../scripts/local-db.mjs';
import { fillJob } from './fill-job.ts';

// Nothing here may reach a database, also when the guard is broken on purpose.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({ ...(await original<object>()), psql: vi.fn() }));

describe('fillJob', () => {
  beforeEach(() => vi.mocked(psql).mockReset());

  it.each(['hiring', 'postgres', 'farraza_e2e_copy', ''])('refuses the database "%s"', (database) => {
    expect(() => fillJob({ id: randomUUID() }, 99, database)).toThrow(/only change farraza_e2e/);
    expect(psql).not.toHaveBeenCalled();
  });

  it.each(["' OR true --", '', 'not-a-uuid'])('refuses "%s" as a Job id', (id) => {
    expect(() => fillJob({ id }, 99)).toThrow(/not a Job id/);
    expect(psql).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, Number.NaN, 100_000, '99' as unknown as number])('refuses to fill a Job up to %j', (total) => {
    expect(() => fillJob({ id: randomUUID() }, total)).toThrow(/whole number/);
    expect(psql).not.toHaveBeenCalled();
  });

  it('says so when there is no such open Job', () => {
    vi.mocked(psql).mockReturnValue('');
    expect(() => fillJob({ id: randomUUID() }, 99)).toThrow(/no such open Job/);
  });

  it('says so when the Job holds more already', () => {
    vi.mocked(psql).mockReturnValue('100');
    expect(() => fillJob({ id: randomUUID() }, 99)).toThrow(/holds 100/);
  });

  it('writes to farraza_e2e', () => {
    const id = randomUUID();
    vi.mocked(psql).mockReturnValue('99');
    fillJob({ id }, 99);
    expect(psql).toHaveBeenCalledExactlyOnceWith('farraza_e2e', expect.stringContaining(id));
  });
});
