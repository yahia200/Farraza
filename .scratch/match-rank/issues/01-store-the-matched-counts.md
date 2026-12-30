# 01: Store how many must-haves and nice-to-haves matched

**What to build:** Every stored keyword result also says how many must-have and how many nice-to-have Requirements matched, for new Applications, for a Re-check, and (after one script) for the rows from before. Nothing on screen changes yet. Spec: "Shared package" (the matched counts and the totals), "Database", stories 30 and 31.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Shared, next to `missedMustHave`: one pure function gives the matched counts, one gives the totals of a list. A Requirement without keywords counts in neither. Unit tests
- [ ] Two whole-number columns on the stored keyword result, both nullable, with one CHECK: both empty, or both 0 or more. Contract emitted, the snapshot and ref files committed as past schema commits did
- [ ] The submit and the Re-check write the counts in the same write as the results. Service specs on both, including a keyword-less Requirement
- [ ] A spec that a public route's answer holds none of the new names
- [ ] A one-off SQL script in `apps/api/scripts/` fills rows whose counts are empty, from their saved results and the Requirements version each was checked against. A result whose version row is gone stays empty
- [ ] The script is checked on a scratch database (never `hiring`), which is dropped afterwards: the same counts a Re-check would write, a second run changes 0 rows. The numbers are in the ticket's comments
- [ ] `docs/db-schema/` and whatever else inserts these rows (the audit's `scale.sql`) are updated
