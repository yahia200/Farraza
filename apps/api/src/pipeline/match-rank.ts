import { requirementTotals, type MatchedCounts, type Requirement } from '@repo/shared';
import type { ApplicationStatus, BoardMatchRank, MatchRank, MatchScoreSummary, RequirementResultSummary } from './pipeline.js';

/** What the ranking reads of one Application of the Job. */
export interface RankRow {
  id: string;
  status: ApplicationStatus;
  /** Its CV text is `readable`. */
  hasReadableCv: boolean;
  /** Its stored keyword result, of whatever Requirements version. */
  result: RequirementResultSummary | undefined;
  /** Its stored embedding match, of whatever Requirements version. */
  match: MatchScoreSummary | undefined;
}

/** The Job's current Requirements. */
export interface CurrentRequirements {
  version: number;
  requirements: readonly Requirement[];
}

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
 * The Match rank of each Application that has one, by Application id: more must-haves matched by
 * keyword, then more nice-to-haves, then the higher score. Equal Applications share a rank and the
 * next one skips (1, 2, 2, 4). `rows` are all of the Job's Applications, so that a rank means the same
 * under every filter.
 *
 * Only an `active` Application with a readable CV and a result with its counts, made against the
 * current Requirements, is ranked, and only when there is something to compare: a Requirement with
 * keywords, or a score. A score counts only when it was made against the current Requirements too;
 * otherwise it is missing, never low.
 */
export function matchRanks(
  rows: readonly RankRow[],
  { version, requirements }: CurrentRequirements,
): Map<string, MatchRank> {
  if (requirements.length === 0) return new Map();
  const totals = requirementTotals(requirements);
  const hasKeywords = totals.mustHaves + totals.niceToHaves > 0;

  const rankable: Rankable[] = [];
  for (const { id, status, hasReadableCv, result, match } of rows) {
    if (status !== 'active' || !hasReadableCv) continue;
    if (result?.version !== version || !result.counts) continue;
    const score = match?.status === 'scored' && match.version === version ? match.score : null;
    if (hasKeywords || score !== null) rankable.push({ id, counts: result.counts, score });
  }
  rankable.sort(compare);

  const ranks = new Map<string, MatchRank>();
  let rank = 0;
  rankable.forEach((row, index) => {
    const previous = rankable[index - 1];
    if (!previous || compare(previous, row) !== 0) rank = index + 1;
    ranks.set(row.id, { rank, ...row.counts });
  });
  return ranks;
}

/**
 * What the board says about its ranks: how many must-haves and nice-to-haves an Application can match,
 * and whether a Re-check is needed. Null without current Requirements.
 *
 * A Re-check is needed when an active Application with a readable CV has no keyword result, or one of
 * an older version: the rule of Re-check's keyword step (`RecheckRepository.countNeeding`), limited to
 * active Applications.
 */
export function boardMatchRank(
  rows: readonly RankRow[],
  { version, requirements }: CurrentRequirements,
): BoardMatchRank | null {
  if (requirements.length === 0) return null;
  return {
    ...requirementTotals(requirements),
    needsRecheck: rows.some(
      ({ status, hasReadableCv, result }) =>
        status === 'active' && hasReadableCv && (!result || result.version < version),
    ),
  };
}
