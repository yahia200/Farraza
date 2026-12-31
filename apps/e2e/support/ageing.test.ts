import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { psql } from '../../../scripts/local-db.mjs';
import { makeEmailLinkOlder, makeJobOlder, makeWaitLonger } from './ageing.ts';

// Nothing here may reach a database, also when the guard is broken on purpose.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({ ...(await original<object>()), psql: vi.fn() }));

describe('makeJobOlder', () => {
  beforeEach(() => vi.mocked(psql).mockReset());

  it.each(['hiring', 'postgres', 'farraza_e2e_copy', ''])('refuses the database "%s"', (database) => {
    expect(() => makeJobOlder({ id: randomUUID() }, { days: 14 }, database)).toThrow(/only change farraza_e2e/);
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

describe('makeEmailLinkOlder', () => {
  const token = randomBytes(32).toString('base64url');
  const link = `http://localhost:3100/reset-password?token=${token}`;

  beforeEach(() => vi.mocked(psql).mockReset());

  it('refuses any other database', () => {
    expect(() => makeEmailLinkOlder(link, { hours: 1 }, 'hiring')).toThrow(/only change farraza_e2e/);
    expect(psql).not.toHaveBeenCalled();
  });

  it.each(['http://localhost:3100/reset-password', 'http://localhost:3100/verify-email?token=short', `${link}'`])('refuses "%s" as a link', (address) => {
    expect(() => makeEmailLinkOlder(address, { hours: 1 })).toThrow(/no token/);
    expect(psql).not.toHaveBeenCalled();
  });

  it('says so when the link was used, replaced or never sent', () => {
    vi.mocked(psql).mockReturnValue('');
    expect(() => makeEmailLinkOlder(link, { hours: 1 })).toThrow(/no longer in the database/);
  });

  it('writes to farraza_e2e, and names the token by its hash only', () => {
    vi.mocked(psql).mockReturnValue('id');
    makeEmailLinkOlder(link, { days: 1 });
    expect(psql).toHaveBeenCalledExactlyOnceWith('farraza_e2e', expect.stringContaining(createHash('sha256').update(token).digest('base64url')));
    expect(vi.mocked(psql).mock.calls[0]![1]).toContain('24 hours');
    expect(vi.mocked(psql).mock.calls[0]![1]).not.toContain(token);
  });
});

describe('makeWaitLonger', () => {
  beforeEach(() => vi.mocked(psql).mockReset());

  it('refuses any other database, and anything but a User id', () => {
    expect(() => makeWaitLonger({ id: randomUUID() }, { days: 1 }, 'hiring')).toThrow(/only change farraza_e2e/);
    expect(() => makeWaitLonger({ id: "' OR true --" }, { days: 1 })).toThrow(/not a User id/);
    expect(psql).not.toHaveBeenCalled();
  });

  it('says so when the User is not on the list', () => {
    vi.mocked(psql).mockReturnValue('');
    expect(() => makeWaitLonger({ id: randomUUID() }, { days: 1 })).toThrow(/not on the Waiting list/);
  });

  it('writes to farraza_e2e, for this User only', () => {
    const id = randomUUID();
    vi.mocked(psql).mockReturnValue(id);
    makeWaitLonger({ id }, { days: 2 });
    expect(psql).toHaveBeenCalledExactlyOnceWith('farraza_e2e', expect.stringMatching(new RegExp(`48 hours.*user_id = '${id}'`)));
  });
});
