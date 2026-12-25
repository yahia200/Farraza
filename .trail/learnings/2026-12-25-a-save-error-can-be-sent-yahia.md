---
title: "A save error can be sent correctly and still be invisible, so check failures on screen with the sheet open"
author: Yahia
date: 2026-12-25
branch: feat/tighter-limits
cost: { minutes: 35, tokens: 349532 }
id: l-6fb207b2
scope: repo
status: active
src: agent
touches:
  - ".scratch/limits-audit/handoff.md"
  - ".scratch/limits-audit/issues/01-tighter-long-answer-limit.md"
  - ".scratch/limits-audit/issues/02-one-kind-per-file-question.md"
  - ".scratch/limits-audit/issues/03-playback-links-and-google-sign-in-limit.md"
  - ".scratch/limits-audit/issues/04-no-api-call-for-signed-out-visitors.md"
  - ".scratch/limits-audit/issues/05-lighter-highlighted-question-picker.md"
  - ".scratch/limits-audit/issues/06-save-button-for-ratings.md"
  - ".scratch/limits-audit/issues/07-open-an-application-with-one-request-less.md"
  - ".scratch/limits-audit/issues/08-fewer-reads-on-the-company-overview.md"
  - ".scratch/limits-audit/issues/09-recheck-button-ready-after-one-request.md"
---

## Decided
Toasts sit one layer above sheets and dialogs. We raised the toast layer instead of lowering the sheet, because a message about a failed save must stay visible whatever is open.
The highlighted-questions popover always keeps room for two lines of hint text, so it does not change size while someone is ticking.

## Tried and ruled out
Trusting that the error toast was in the page. It was there, but hidden: toast and sheet had the same z-index, and on a tie the later element in the page wins.
Blaming the save logic when a close of the picker sent no request. The real cause was the popover moving: the hint went from two lines to one after a tick, so the next click landed on another row and undid the choice.

## Watch out
Unit tests, types and lint all pass with both bugs. Force a failed save in a browser with the sheet open, and look at the screen, not only the DOM.
Any popover anchored above its button moves its rows when its text changes height.
API tests can pass on code that does not compile, because Vitest strips types without checking them. Run the API build as well.

In the code: `apps/web/components/ui/toast.tsx` (viewport `z-60`), `apps/web/components/ui/sheet.tsx` (`z-50`), `apps/web/components/dashboard/candidates/highlighted-questions-picker.tsx` (`min-h-[2lh]` on the hint), `pnpm --filter api build`.
