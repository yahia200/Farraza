# 03: The Match rank column replaces "Sort by score"

**What to build:** The candidate table shows a sortable Match rank column right after Candidate, with its tooltips, and "Sort by score" is gone, down to the raw score in the API's answer. Spec: "Web" (with its table of texts), "Shared package", "API". Stories 1 to 4, 8 to 11, 15, 19, 20, 22, 24, 27, 28, 32.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] The tooltip and header texts are pure functions in the shared package, with unit tests: the exact texts of the spec's table, a half whose total is 0 left out, no text when both are 0
- [ ] Best first on the first click of the header; "–" last in both directions; the table still opens newest first; a stage filter doesn't change a rank
- [ ] No column when the board's `matchRank` is null. The board view shows no rank
- [ ] The header tooltip follows the Highlighted question columns. Every tooltip's text also reaches screen readers and keyboard users
- [ ] Who may run a Re-check is decided by the existing permission helper
- [ ] Deleted: the toggle, its hidden column, the shared module behind it and its tests, the card's score and state in the API, `dal.ts` and the specs, and anything (such as a table feature) that only they used
- [ ] `.claude/rules/web/candidates.md` and `.claude/rules/api/pipeline.md` are updated
