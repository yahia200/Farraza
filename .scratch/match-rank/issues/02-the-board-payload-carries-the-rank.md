# 02: The board payload carries the Match rank

**What to build:** `GET .../applications` gives each card its `matchRank` (null, or the rank with its two matched counts) and the board one `matchRank` object (the Job's two totals and whether a Re-check is needed; null without current Requirements). Spec: "What is ranked", "The order", "API". Stories 5 to 7, 9 to 18, 21 to 23, 29, 31.

The card's old score and state stay beside it until ticket 03 has moved the web app off them.

**Blocked by:** 01

**Status:** resolved

- [x] One pure function in the pipeline feature takes the rows and returns the ranks; the ranking rule is nowhere else
- [x] Board specs, through the service and its in-memory fake, for every rule listed under seam 1 of the spec's "Testing Decisions"
- [x] "A Re-check is needed" looks at active Applications with a readable CV only, and reads no CV text
- [x] The number of queries is fixed per board, and a Job without Applications makes none of the new ones. The totals still come with it
- [x] Any raw SQL, and each repository read whose filter a fake can't prove, is run once read-only or on a scratch database
- [x] `.claude/rules/api/pipeline.md` is updated

## Comments

**For ticket 03**

- Card: `matchRank: { rank, mustHavesMatched, niceToHavesMatched } | null`. Board, beside `columns`: `matchRank: { mustHaves, niceToHaves, needsRecheck } | null`. Types in `apps/api/src/pipeline/pipeline.ts`: `MatchRank`, `BoardMatchRank`. The four count names are those of `MatchedCounts` and `RequirementTotals` in `@repo/shared`, so the tooltip functions can take those types.
- In a Job without keywords both totals are 0 while cards still have ranks.
- `needsRecheck` can be false while some active cards show "–": no readable CV, counts not filled in yet, or no score in a Job without keywords.
- Still sent for the web app of today, to delete with it: the card's `matchScore` and `matchState`. `MatchScoreSummary` (its `reason` too) and `findMatchScores` stay as far as the ranking needs `version`, `status` and `score`. `matchStateOf` stays: the detail uses it.

**Where it is:** the rules are in `apps/api/src/pipeline/match-rank.ts` and nowhere else. `findRequirementResults` replaced `findMissedMustHaveIds` and serves both the marker and the counts. `findReadableCvIds` is the one new query per board, beside the read of the current Requirements.

**Checked on scratch database `matchrank_02`** (dropped): `scale.sql`, then random versions, counts, scores and CV states. The real `PipelineService.board` over 629 Jobs and 49,983 Applications against the spec's rules written a second time in SQL (`rank() OVER`): the same 10,303 ranks and counts (788 of them ties), the same markers, `matchRank` null for the 157 Jobs with an empty list, a Re-check needed for 393 and not for 79. The slowest board took 62 ms.

**Broken on purpose, 2026-12-30** (one break at a time, each undone).

- Reported by the implementer of this ticket: 20 breaks, 19 caught; the last one was a guard that can't be reached.
- After the code review: 11 breaks. `pipeline.board.spec.ts` went red for 8: nice-to-haves before must-haves, a missing score first or read as 0, the lower score first, no skip after a tie, every status ranked, an older score counted, a Re-check needed for a rejected Application. `pipeline.repository.spec.ts` went red for empty counts read as 0.
- The other two were about "readable CV" without the status of the CV text, in `findReadableCvIds` or in `RecheckRepository.countNeeding`. In `findReadableCvIds` no test caught it. `pipeline.repository.spec.ts` now compares the joins of both, and goes red for either.
