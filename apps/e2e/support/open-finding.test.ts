import { expect as see } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { openFinding } from './open-finding.ts';

/** A-37 when this many notes are shown: two today, one once it is fixed. */
const notes = (shown: () => number) =>
  openFinding('A-37', {
    today: async () => see(shown(), 'two notes').toBe(2),
    fixed: async () => see(shown(), 'one note').toBe(1),
  });

describe('openFinding', () => {
  it("passes on today's wrong result", async () => {
    await expect(notes(() => 2)).resolves.toBeUndefined();
  });

  it('fails with the id once the right result is seen', async () => {
    await expect(notes(() => 1)).rejects.toThrow('A-37 looks fixed: remove `openFinding` and update the ledger');
  });

  it('fails as a broken test on anything else, and shows both checks', async () => {
    const failure = notes(() => 0);
    await expect(failure).rejects.toThrow(/^The test of A-37 is broken/);
    await expect(failure).rejects.toThrow(/two notes[^]*one note/);
    await expect(failure).rejects.not.toThrow('looks fixed');
  });

  it('fails when both hold at once', async () => {
    const both = openFinding('A-37', { today: async () => {}, fixed: async () => {} });
    await expect(both).rejects.toThrow(/^The test of A-37 is broken: .*at the same time/);
  });

  it.each(['today', 'fixed'] as const)('fails as a broken test when `%s` ends in anything but a failed assertion', async (broken) => {
    const crash = async () => {
      throw new TypeError('page.lcator is not a function');
    };
    // Without this, a mistake in `fixed` would read as "not fixed yet" for ever.
    const checks = { today: async () => see(2).toBe(2), fixed: async () => see(2).toBe(1), [broken]: crash };
    await expect(openFinding('A-37', checks)).rejects.toThrow(/^The test of A-37 is broken: .*`(today|fixed)`[^]*page.lcator is not a function/);
  });

  it('goes by the result that stays, when the first one was only on its way', async () => {
    let shown = 1;
    const growing = openFinding('A-37', {
      today: async () => {
        shown = 2;
        see(shown).toBe(2);
      },
      fixed: async () => see(shown).toBe(1),
    });
    await expect(growing).resolves.toBeUndefined();
  });
});
