# 06: Save button for Ratings

**What to build:** A Member picks the overall Rating and Criterion scores, then presses Save, which sends them in one request. Spec stories 18-21.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Choosing scores sends nothing until Save is pressed
- [x] Save sends the overall and all changed Criteria together
- [x] Save is disabled when nothing changed or no overall is chosen, with the reason in a tooltip
- [x] A failed save shows the stored Rating again with a message
- [x] Closing the Application without saving discards the choices
- [x] Checked by hand in the browser

## Comments

No API change: `PUT .../applications/:id/rating` already takes several Criteria. The web app has no tests, so the ticked web behaviour is covered by types, the build and the `ratingToSave` tests; the browser check is still open.

Decisions the spec did not settle:

- What Save sends and why it is disabled is a pure function, `ratingToSave` in `packages/shared/src/ratings.ts`, so it can be tested (web-only logic already lives there, e.g. `screeningDisplay`).
- Criteria can be chosen before the overall; before, they were disabled until it was given, which would have left "no overall is chosen" nothing to explain. The "Give an overall rating first" line is gone and the tooltip says it (`DisabledReason`, `apps/web/components/disabled-reason.tsx`).
- The buttons are disabled while a save runs, so a choice made then can't be wiped when the draft is dropped.
- After a failed save the choices are discarded and the stored Rating shows, so the Member has to choose again.
- No "Discard changes" button: the ticket asks only for Save, and closing the candidate discards.
- The draft is reset in a `useLayoutEffect` cleanup, because `cacheComponents` hides a left route with `<Activity>` rather than unmounting it (`apps/web/node_modules/next/dist/docs/app/guides/preserving-ui-state.md`).
- The state update after the `await` has its own `startTransition` (https://react.dev/reference/react/useTransition#react-doesnt-treat-my-state-update-after-await-as-a-transition; React ships no local docs, so this is from memory of that page).
- Save is the shadcn `Button` with the same icon, `Spinner` and tooltip pattern as the Settings tab's `settings-save.tsx`.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- Nothing was sent until Save, which sent the overall and both Criteria in one request. The tooltip gave the reason while Save was disabled. Closing without saving dropped the choice.
- Fixed here: a failed save's message was hidden, because toasts and the sheet had the same `z-50` and the sheet comes later in the page. The toast viewport is now `z-60` (`components/ui/toast.tsx`).
