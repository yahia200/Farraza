---
title: "A Re-check pauses briefly between batches, and does not refresh the pages right after a failed one"
author: Yahia
date: 2026-12-30
branch: worktree-agent-a189884acce5095ee
cost: { minutes: 15, tokens: 14604 }
id: l-988cddc6
scope: repo
status: active
src: agent
touches:
  - apps/e2e/support/data.ts
  - apps/e2e/support/valid-bodies.ts
  - apps/e2e/tests/background-work.spec.ts
  - apps/e2e/tests/open-findings.spec.ts
  - apps/e2e/tests/races.spec.ts
  - apps/e2e/tests/roles.spec.ts
  - apps/api/src/recheck/dto/recheck-batch.dto.ts
  - apps/api/src/recheck/queue-startup.spec.ts
  - apps/api/src/recheck/queue-startup.ts
  - apps/api/src/recheck/recheck.constants.ts
---

## Decided
- A page that sends one Server Action after the other leaves a short gap (300 ms) between them. Next.js shows the result of an action only when no other is waiting, so without the gap a Save made during a Re-check kept its spinner until the whole run ended (12 seconds with 12 Applications, measured in a browser).
- After a failed batch, the candidate pages are refreshed on "Check again" or on leaving, not at once. The refresh renders the current page again, and while the API is down that replaced the Settings page, unsaved edits included, with the error page.
- The Re-check control takes the Requirements version as a prop, not as its key, because a remount on Save ended the run.

In the code: `BREAK_MS`, `showNewResults` and `Visit.outdated` in `apps/web/components/dashboard/jobs/settings/recheck-control.tsx`; `refreshCandidates` in `apps/web/app/actions/jobs.ts`.
## Tried and ruled out
- Refreshing after every end of a run, a failed one too: with the API stopped, the page became "We couldn't load this page" and "Check again" was gone.
## Watch out
- An end-to-end test that fails only the batch call misses this. Refuse every call of the visitor (`faults.refuse({ visitor })`).
