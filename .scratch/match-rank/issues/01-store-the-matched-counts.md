# 01: Store how many must-haves and nice-to-haves matched

**What to build:** Every stored keyword result also says how many must-have and how many nice-to-have Requirements matched, for new Applications, for a Re-check, and (after one script) for the rows from before. Nothing on screen changes yet. Spec: "Shared package" (the matched counts and the totals), "Database", stories 30 and 31.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Shared, next to `missedMustHave`: one pure function gives the matched counts, one gives the totals of a list. A Requirement without keywords counts in neither. Unit tests
- [x] Two whole-number columns on the stored keyword result, both nullable, with one CHECK: both empty, or both 0 or more. Contract emitted, the snapshot and ref files committed as past schema commits did
- [x] The submit and the Re-check write the counts in the same write as the results. Service specs on both, including a keyword-less Requirement
- [x] A spec that a public route's answer holds none of the new names
- [x] A one-off SQL script in `apps/api/scripts/` fills rows whose counts are empty, from their saved results and the Requirements version each was checked against. A result whose version row is gone stays empty
- [x] The script is checked on a scratch database (never `hiring`), which is dropped afterwards: the same counts a Re-check would write, a second run changes 0 rows. The numbers are in the ticket's comments
- [x] `docs/db-schema/` and whatever else inserts these rows (the audit's `scale.sql`) are updated

## Comments

**For ticket 02**

- `@repo/shared` `requirements.ts`: `matchedCounts(requirements, results)` gives `{ mustHavesMatched, niceToHavesMatched }` (type `MatchedCounts`), `requirementTotals(requirements)` gives `{ mustHaves, niceToHaves }` (type `RequirementTotals`).
- Columns `must_haves_matched` and `nice_to_haves_matched` (`mustHavesMatched`, `niceToHavesMatched` on `ApplicationRequirementResult`). Both null means "not filled in yet"; a CHECK rules out one null or a negative number, so testing one of them for null is enough.
- An empty current version still stores a result, with 0 and 0. So does a version where no Requirement has keywords: only the totals tell "nothing to compare" from "nothing matched".
- A spec that answers for this table over `recordingDb` must give the two columns, or Prisma refuses the row (`pipeline.repository.spec.ts`).

**The fill script** is `apps/api/scripts/fill-matched-counts.sql`. Checked on scratch database `matchrank_01` (dropped): the schema of before with the 39,945 results of `scale.sql`, then the two columns added with `prisma db update`, then random Requirements and results.

- First run: `UPDATE 38209`. The other 1,736 stayed as they were: 1,143 whose version row is gone (still empty) and 593 that already had counts. Second run: `UPDATE 0`.
- All 39,945 rows equal what `matchedCounts` gives, including 3,572 with a stored result missing and 3,484 with only booleans.
- 500 of them written again with the real `RecheckRepository.saveResult`: the same counts. 200 writes of an older version changed nothing.

**After a rollback, running the script again is not enough** (the spec's release step 4 says it is). A Re-check by the old API replaces `results` and `version` of a row that already has counts and leaves the old counts, so the row is wrong but not empty. The script changes only empty rows, as the spec asks; its header has the one statement that empties all counts first. Ticket 05 should put that in the release order.

**Broken on purpose, 2026-12-30** (after the code review; one break at a time, each undone): 15 breaks, all caught.

- The rule in `requirements.ts` (a miss or a missing result counted, a keyword-less Requirement counted, the tiers swapped, the counts left out, the marker turned round): `requirements.test.ts` went red.
- The submit or the Re-check storing 0 nice-to-haves, the Re-check storing no marker: `applications.service.spec.ts`, `recheck.service.spec.ts`.
- A count left out of a write, or the two swapped: `applications.repository.spec.ts`, `recheck.repository.spec.ts`.
- A total on the public Job page, a count in the answer to a submit: `applications.service.spec.ts`.

Since the review, the submit and the Re-check both take the whole result from `checkRequirements` in `@repo/shared`.
