import { requirementTotals, type MatchedCounts, type NotRankedReason } from '@repo/shared';
import type { CurrentRequirements } from '../jobs/job.js';
import type {
  ApplicationCard,
  ApplicationStatus,
  BoardMatchRank,
  CvState,
  MatchScoreSummary,
  RequirementResultSummary,
} from './pipeline.js';

/** What the ranking reads of one Application of the Job. */
export interface RankRow {
  id: string;
  status: ApplicationStatus;
  /** What became of its CV text; `none` without a CV. */
  cvState: CvState;
  /** Its stored keyword result, of whatever Requirements version. */
  result: RequirementResultSummary | undefined;
  /** Its stored embedding match, of whatever Requirements version. */
  match: MatchScoreSummary | undefined;
}

/** An Application's Match rank, or why it has none: exactly one of the two is null. */
export type RankOrReason = Pick<ApplicationCard, 'matchRank' | 'notRankedReason'>;

type Rankable = { id: string; counts: MatchedCounts; score: number | null };

/** Best first; 0 for two Applications that share a rank. A missing score comes after every score. */
function compare(a: Rankable, b: Rankable): number {
  return (
    b.counts.mustHavesMatched - a.counts.mustHavesMatched ||
    b.counts.niceToHavesMatched - a.counts.niceToHavesMatched ||
    Number(a.score === null) - Number(b.score === null) ||
    (b.score ?? 0) - (a.score ?? 0)
  );
}

/**
 * The keyword result is missing or of older Requirements, and a Re-check would replace it: the rule of
 * Re-check's keyword step (`RecheckRepository.countNeeding`), limited to active Applications.
 */
function needsRecheck({ status, cvState, result }: RankRow, version: number): boolean {
  return status === 'active' && cvState === 'readable' && (!result || result.version < version);
}

/**
 * What one Application is ranked by, or the first reason, in this order, why it can't be. The order is
 * the owner's: a closed Application is never told about its CV, nor an unreadable CV about a Re-check.
 */
function rankableOrReason(
  row: RankRow,
  version: number,
  hasKeywords: boolean,
): Omit<Rankable, 'id'> | NotRankedReason {
  const { status, cvState, result, match } = row;
  if (status !== 'active') return status;
  if (cvState === 'none') return 'no_cv';
  if (cvState !== 'readable') return 'cv_unreadable';
  if (needsRecheck(row, version)) return 'needs_recheck';
  // Left: counts not filled in yet, or a result of Requirements saved after ours were read.
  if (result?.version !== version || !result.counts) return 'not_available';
  const score = match?.status === 'scored' && match.version === version ? match.score : null;
  if (!hasKeywords && score === null) return 'not_available';
  return { counts: result.counts, score };
}

/**
 * The Match rank of each Application, or why it has none, by Application id: more must-haves matched by
 * keyword, then more nice-to-haves, then the higher score. Equal Applications share a rank and the
 * next one skips (1, 2, 2, 4). `rows` are all of the Job's Applications, so that a rank means the same
 * under every filter.
 *
 * Only an `active` Application with a readable CV and a result with its counts, made against the
 * current Requirements, is ranked, and only when there is something to compare: a Requirement with
 * keywords, or a score. A score counts only when it was made against the current Requirements too;
 * otherwise it is missing, never low.
 *
 * Empty without current Requirements: the Job then has no ranks to explain.
 */
export function matchRanks(
  rows: readonly RankRow[],
  { version, requirements }: CurrentRequirements,
): Map<string, RankOrReason> {
  if (requirements.length === 0) return new Map();
  const totals = requirementTotals(requirements);
  const hasKeywords = totals.mustHaves + totals.niceToHaves > 0;

  const ranks = new Map<string, RankOrReason>();
  const rankable: Rankable[] = [];
  for (const row of rows) {
    const found = rankableOrReason(row, version, hasKeywords);
    if (typeof found === 'string') ranks.set(row.id, { matchRank: null, notRankedReason: found });
    else rankable.push({ id: row.id, ...found });
  }
  rankable.sort(compare);

  let rank = 0;
  rankable.forEach((row, index) => {
    const previous = rankable[index - 1];
    if (!previous || compare(previous, row) !== 0) rank = index + 1;
    ranks.set(row.id, { matchRank: { rank, ...row.counts }, notRankedReason: null });
  });
  return ranks;
}

/**
 * What the board says about its ranks: how many must-haves and nice-to-haves an Application can match,
 * and whether a Re-check is needed, which is when some Application has no rank for that reason. Null
 * without current Requirements.
 */
export function boardMatchRank(
  rows: readonly RankRow[],
  { version, requirements }: CurrentRequirements,
): BoardMatchRank | null {
  if (requirements.length === 0) return null;
  return {
    ...requirementTotals(requirements),
    needsRecheck: rows.some((row) => needsRecheck(row, version)),
  };
}
