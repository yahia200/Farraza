import type { MatchedCounts, RequirementTotals } from './requirements.js';

/** Why an Application has its Match rank, or null in a Job where no Requirement has keywords. */
export function matchRankText(
  { mustHavesMatched, niceToHavesMatched }: MatchedCounts,
  { mustHaves, niceToHaves }: RequirementTotals,
): string | null {
  const halves: string[] = [];
  if (mustHaves > 0) halves.push(`${mustHavesMatched}/${mustHaves} must-haves`);
  if (niceToHaves > 0) halves.push(`${niceToHavesMatched}/${niceToHaves} nice-to-haves`);
  return halves.length > 0 ? halves.join(' · ') : null;
}

/**
 * What the Match rank column's header says, one sentence group per line. Only a Member who may run a
 * Re-check (`canManageJobs`) is told to.
 */
export function matchRankHeaderTexts({
  needsRecheck,
  canRecheck,
}: {
  needsRecheck: boolean;
  canRecheck: boolean;
}): string[] {
  const texts = ['A guide, not a verdict.'];
  if (needsRecheck) {
    texts.push(canRecheck ? 'Requirements changed. Run Re-check in Settings.' : 'Requirements changed.');
  }
  return texts;
}
