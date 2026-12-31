import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { psql } from '../../../scripts/local-db.mjs';
import { feedbackFrom } from './stored-feedback.ts';

// Nothing here may reach a database.
vi.mock('../../../scripts/local-db.mjs', async (original) => ({ ...(await original<object>()), psql: vi.fn() }));

describe('feedbackFrom', () => {
  beforeEach(() => vi.mocked(psql).mockReset());

  it.each(["' OR true --", '', 'not-a-uuid'])('refuses "%s" as a User id', (id) => {
    expect(() => feedbackFrom({ id })).toThrow(/not a User id/);
    expect(psql).not.toHaveBeenCalled();
  });

  it('reads the rows from farraza_e2e', () => {
    const id = randomUUID();
    vi.mocked(psql).mockReturnValue('[{"message" : "Two\\nlines", "page" : null}]');
    expect(feedbackFrom({ id })).toEqual([{ message: 'Two\nlines', page: null }]);
    expect(psql).toHaveBeenCalledExactlyOnceWith('farraza_e2e', expect.stringContaining(id));
  });
});
