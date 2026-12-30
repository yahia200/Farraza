---
title: "Toasts open on the left only while the review panel is open, because hovering a toast keeps it over the button"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 1, tokens: 2159 }
id: l-dcd09742
scope: repo
status: active
src: agent
touches:
  - apps/web/components/ui/toast.tsx
  - apps/web/components/dashboard/overview/review-sheet.tsx
  - apps/web/components/dashboard/jobs/settings/settings-save.tsx
  - ".claude/rules/web/shadcn-files.md"
---

## Decided
On 2026-12-30 Yahia asked to move the toast to the left, after the failed-check toast covered the Finish button of the review panel and it could not be clicked again. The toast opens right under the mouse, and hovering stops its closing timer, so it stays for as long as the mouse is there. The agent limited the move to the time the review panel is open.
In the code: `data-toasts-left` on the `SheetContent` in `review-sheet.tsx`, read by `ToastViewport` in `components/ui/toast.tsx` with `body:has(...)`. The timer pause is in Base UI 1.10.0, `toast/viewport/ToastViewport.js`.

## Tried and ruled out
- Moving every toast to the left: the job Settings tab keeps its Save button at the bottom left because toasts open at the bottom right, so the same fault could appear there.
- Showing the error as text inside the panel: suggested by the agent, and Yahia chose to move the toast instead.

## Watch out
- Below the `sm` width the toast still spans the bottom of the screen and covers the panel's buttons. Not tested on a phone.
- A new panel with buttons at the bottom right needs the same marker.
- The failing test was written with the review panel on 2026-12-27 but first ran in the release run of 2026-12-30.
In the code: `pnpm e2e failed-calls.spec.ts:482 --repeat-each=10` failed 10 of 10 before the change and passed 10 of 10 after it.
