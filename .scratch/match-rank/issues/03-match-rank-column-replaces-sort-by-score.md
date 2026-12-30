# 03: The Match rank column replaces "Sort by score"

**What to build:** The candidate table shows a sortable Match rank column right after Candidate, with its tooltips, and "Sort by score" is gone, down to the raw score in the API's answer. Spec: "Web" (with its table of texts), "Shared package", "API". Stories 1 to 4, 8 to 11, 15, 19, 20, 22, 24, 27, 28, 32.

**Blocked by:** 02

**Status:** resolved

- [x] The tooltip and header texts are pure functions in the shared package, with unit tests: the exact texts of the spec's table, a half whose total is 0 left out, no text when both are 0
- [x] Best first on the first click of the header; "–" last in both directions; the table still opens newest first; a stage filter doesn't change a rank
- [x] No column when the board's `matchRank` is null. The board view shows no rank
- [x] The header tooltip follows the Highlighted question columns. Every tooltip's text also reaches screen readers and keyboard users
- [x] Who may run a Re-check is decided by the existing permission helper
- [x] Deleted: the toggle, its hidden column, the shared module behind it and its tests, the card's score and state in the API, `dal.ts` and the specs, and anything (such as a table feature) that only they used
- [x] `.claude/rules/web/candidates.md` and `.claude/rules/api/pipeline.md` are updated

## Comments

**For ticket 05**

- For the end-to-end test: the column header is a button named "Match rank", inside the first header cell after Candidate; the first click sorts best first. A rank is a button named by its number, with the tooltip's text as its accessible description. In a Job without keywords it is plain text. "–" is hidden from assistive technology and reads "Not ranked".
- The header's texts are the sort button's accessible description: "A guide, not a verdict.", then "Requirements changed. Run Re-check in Settings." (or "Requirements changed.") when a Re-check is needed.
- Applications with the same rank, and those with "–", keep the order of the board among themselves (by Stage), as in every other column. Sorting by the header replaces the newest-first order.
- `.claude/rules/web/candidates.md`, `.claude/rules/api/pipeline.md` and `docs/db-schema/match-scores.md` are updated. The backlog's items are not.
- No end-to-end test used the toggle or the card's score, so none changed.

**Not checked:** nobody has looked at the column in a browser yet: both tooltips on hover and on keyboard focus, and the table at 375px.
