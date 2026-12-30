# 04: The labels leave the candidate sheet

**What to build:** The sheet shows each Requirement's keyword result and nothing about topics or scoring. Spec: "Web" (last bullet), "Shared package" (what is deleted), "API" (the detail payload). Stories 25, 26, 32.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Gone from the sheet: the "Topic match" lines, the note under them, "Scoring…" and "Not scored: …". The keyword lines, "CV could not be read" and the "Missing must-have" marker are as before
- [x] The detail payload's embedding match holds only its version and state. The detail specs say so
- [x] Deleted from the shared package: the bands, the two cutoffs, and the module that words bands and scoring states, each with its tests. The scorer and its weights stay
- [x] The end-to-end tests that read "Topic match" or "Not scored" check the detail's state instead, and the `e2e` skill's text agrees. They are type-checked and linted, not run
- [x] `.claude/rules/web/candidate-sheet.md`, `.claude/rules/api/embedding-match.md` (including its sentence on cutoffs) and `docs/db-schema/match-scores.md` are updated

## Comments

2026-12-30, for the next tickets:

- **API types.** `EmbeddingMatchView` is `{ version, state }` and `EmbeddingMatchRow` is `{ version, status, reason }`. `findDetail` no longer selects `scores`, and reads the Requirements of the checked version only. `matchStateOf` and `MatchState` are shared with the card: ticket 02 removes the card's use, the detail still needs both.
- **Web.** `lib/dal.ts` no longer maps the detail's `embeddingMatch`, because nothing on screen reads it. `MatchStateView` is left only for the card's `matchState` (tickets 02 and 03).
- **Shared.** The sheet's keyword wording is `keywordResultText` in `packages/shared/src/requirements.ts`. `match-sort.ts` is untouched.
- **Left for ticket 05:** the band sentence in ADR-0008, and the cutoffs in the backlog's Layer 3 item. ADR-0010's sentence that an Application reads "Not scored" is already changed.
- The end-to-end tests were type-checked and linted, not run.

**Broken on purpose, 2026-12-30** (after the code review; one break at a time, each undone): 7 breaks.

- "Not checked" worded as not matched, the found keywords not named: `requirements.test.ts` went red.
- The detail sending the stored row, a `pending` row read as scored: `pipeline.detail.spec.ts`.
- The detail reading `scores`, or the Requirements of an Application that was never checked: `pipeline.repository.spec.ts`.
- The Requirements of the version that was scored instead of checked: no test caught it. The spec in `pipeline.repository.spec.ts` now looks at the version it asks for, and goes red.
