# 04: The labels leave the candidate sheet

**What to build:** The sheet shows each Requirement's keyword result and nothing about topics or scoring. Spec: "Web" (last bullet), "Shared package" (what is deleted), "API" (the detail payload). Stories 25, 26, 32.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Gone from the sheet: the "Topic match" lines, the note under them, "Scoring…" and "Not scored: …". The keyword lines, "CV could not be read" and the "Missing must-have" marker are as before
- [ ] The detail payload's embedding match holds only its version and state. The detail specs say so
- [ ] Deleted from the shared package: the bands, the two cutoffs, and the module that words bands and scoring states, each with its tests. The scorer and its weights stay
- [ ] The end-to-end tests that read "Topic match" or "Not scored" check the detail's state instead, and the `e2e` skill's text agrees. They are type-checked and linted, not run
- [ ] `.claude/rules/web/candidate-sheet.md`, `.claude/rules/api/embedding-match.md` (including its sentence on cutoffs) and `docs/db-schema/match-scores.md` are updated
