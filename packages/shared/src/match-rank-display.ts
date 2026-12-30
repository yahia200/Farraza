import type { ApplicationStatus } from './pipeline.js';
import type { MatchedCounts, RequirementTotals } from './requirements.js';

/**
 * Why an Application has no Match rank: a status other than `active`, or
 * - `no_cv`: it was sent without a CV.
 * - `cv_unreadable`: its CV gave no usable text.
 * - `needs_recheck`: it was never checked, or only against older Requirements.
 * - `not_available`: a score or its matched counts are missing, which the reviewer can't change.
 */
export type NotRankedReason =
  | Exclude<ApplicationStatus, 'active'>
  | 'no_cv'
  | 'cv_unreadable'
  | 'needs_recheck'
  | 'not_available';

const NOT_RANKED_TEXTS: Record<NotRankedReason, string> = {
  rejected: 'Rejected candidates are not ranked.',
  hired: 'Hired candidates are not ranked.',
  withdrawn: 'Withdrawn candidates are not ranked.',
  no_cv: 'No CV.',
  cv_unreadable: 'CV could not be read.',
  needs_recheck: 'Not checked against the current requirements.',
  not_available: "Ranking isn't available for this CV yet.",
};

/**
 * What the "–" of an Application without a Match rank says. Only a Member who may run a Re-check
 * (`canManageJobs`) is told to.
 */
export function notRankedText(reason: NotRankedReason, { canRecheck }: { canRecheck: boolean }): string {
  const text = NOT_RANKED_TEXTS[reason];
  return reason === 'needs_recheck' && canRecheck ? `${text} Run Re-check in Settings.` : text;
}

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
