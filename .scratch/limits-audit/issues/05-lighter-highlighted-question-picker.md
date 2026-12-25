# 05: Lighter Highlighted question picker

**What to build:** The picker's choices arrive with the pipeline board, so the candidates page no longer reads the form, and ticks are saved once when the picker closes. Spec stories 22-25.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The candidates page makes one API request fewer for Members who can manage Jobs
- [x] The choices come from the latest published form, never the draft
- [x] Interviewers receive no choices and see no picker
- [x] Ticking several Questions then closing sends one save; closing with no change sends none
- [x] A failed save restores the previous ticks and shows a message
- [x] Board tests cover the choices by role

## Comments

- The board's new field is `highlightQuestionChoices`: `null` for those who can't manage Jobs and when no form is published. One read of the published form serves both the choices and the chosen Questions.
- The draft is dropped if the page is left with the picker still open (the browser's Back button).
- Reference: `useOptimistic`, https://react.dev/reference/react/useOptimistic.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- The candidates page no longer requests the form. Three ticks then closing sent one save; closing unchanged sent none; a forced failure restored the ticks and showed the message.
- Fixed here: the popover moved when its limit hint went from two lines to one, so the next click could land on another Question. Two lines are now kept for the hint.
