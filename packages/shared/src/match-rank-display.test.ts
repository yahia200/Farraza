import { describe, expect, it } from 'vitest';
import { matchRankHeaderTexts, matchRankText, notRankedText, type NotRankedReason } from './match-rank-display.js';

/* The Match rank column's tooltips, word for word as in `.scratch/match-rank/spec.md` ("Web"). */

describe('matchRankText', () => {
  it('says how many must-haves and nice-to-haves matched, out of how many', () => {
    expect(
      matchRankText({ mustHavesMatched: 4, niceToHavesMatched: 2 }, { mustHaves: 5, niceToHaves: 3 }),
    ).toBe('4/5 must-haves · 2/3 nice-to-haves');
  });

  it('keeps a half that matched nothing', () => {
    expect(
      matchRankText({ mustHavesMatched: 0, niceToHavesMatched: 0 }, { mustHaves: 5, niceToHaves: 3 }),
    ).toBe('0/5 must-haves · 0/3 nice-to-haves');
  });

  it('leaves out a half whose total is 0', () => {
    expect(
      matchRankText({ mustHavesMatched: 4, niceToHavesMatched: 0 }, { mustHaves: 5, niceToHaves: 0 }),
    ).toBe('4/5 must-haves');
    expect(
      matchRankText({ mustHavesMatched: 0, niceToHavesMatched: 2 }, { mustHaves: 0, niceToHaves: 3 }),
    ).toBe('2/3 nice-to-haves');
  });

  it('is null when no Requirement has keywords', () => {
    expect(
      matchRankText({ mustHavesMatched: 0, niceToHavesMatched: 0 }, { mustHaves: 0, niceToHaves: 0 }),
    ).toBeNull();
  });
});

describe('notRankedText', () => {
  it.each<[NotRankedReason, string]>([
    ['rejected', 'Rejected candidates are not ranked.'],
    ['hired', 'Hired candidates are not ranked.'],
    ['withdrawn', 'Withdrawn candidates are not ranked.'],
    ['no_cv', 'No CV.'],
    ['cv_unreadable', 'CV could not be read.'],
    ['not_available', "Ranking isn't available for this CV yet."],
  ])('says the same to everyone for %s', (reason, text) => {
    expect(notRankedText(reason, { canRecheck: true })).toBe(text);
    expect(notRankedText(reason, { canRecheck: false })).toBe(text);
  });

  it('says what to do about a missing check only to a Member who may run the Re-check', () => {
    expect(notRankedText('needs_recheck', { canRecheck: true })).toBe(
      'Not checked against the current requirements. Run Re-check in Settings.',
    );
    expect(notRankedText('needs_recheck', { canRecheck: false })).toBe(
      'Not checked against the current requirements.',
    );
  });
});

describe('matchRankHeaderTexts', () => {
  it('says only that the rank is a guide when no Re-check is needed', () => {
    expect(matchRankHeaderTexts({ needsRecheck: false, canRecheck: true })).toEqual(['A guide, not a verdict.']);
    expect(matchRankHeaderTexts({ needsRecheck: false, canRecheck: false })).toEqual(['A guide, not a verdict.']);
  });

  it('adds what to do for a Member who may run the Re-check', () => {
    expect(matchRankHeaderTexts({ needsRecheck: true, canRecheck: true })).toEqual([
      'A guide, not a verdict.',
      'Requirements changed. Run Re-check in Settings.',
    ]);
  });

  it('adds only that the Requirements changed for a Member who may not', () => {
    expect(matchRankHeaderTexts({ needsRecheck: true, canRecheck: false })).toEqual([
      'A guide, not a verdict.',
      'Requirements changed.',
    ]);
  });
});
