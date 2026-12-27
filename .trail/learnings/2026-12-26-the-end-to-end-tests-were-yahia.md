---
title: "The end-to-end tests were proven by breaking the app on purpose, and what stayed green"
author: Yahia
date: 2026-12-26
branch: staging
cost: { minutes: 1, tokens: 2194 }
id: l-6679c206
scope: repo
status: active
src: agent
touches:
  - apps/e2e/tests/races.spec.ts
  - apps/e2e/tests/accounts.spec.ts
  - apps/e2e/tests/setup.spec.ts
  - apps/e2e/tests/background-work.spec.ts
---

## Decided
- To prove a test can fail, break the app on purpose in a throwaway worktree and check which test goes red. 122 breakages turned 140 of the 143 tests red. The other three are the two setup tests and the one that only saves data for the next release run.

## Tried and ruled out
- Making verification links reusable by no longer deleting the used one: the test stays green, because the auth package also deletes all of the user's links after a success. Break both.
- Making reset links reusable the same way: the link is also tied to the old password hash. Break that too.
- Keeping other sessions alive after a reset by only skipping the delete: the package lists the sessions again and throws, so the test goes red at the wrong step. Make the list empty as well.
- Making scoring throw for an unreadable CV: a Re-check never selects such a CV, so the code is not reached. Break the selection.
- Removing the page refresh at sign-in and sign-out: no test goes red, so nothing protects those calls.

## Watch out
- Going red is not enough: check that the test stopped at the line the breakage was aimed at.
- The race for a second Re-check catches its original bug (the finished job removed through the job, not the queue) in only about one run in six, an estimate from 2 failures in 110 races. The unit test covers it reliably.
- With a broken health check the run stops before any test, so the health test cannot be what reports it.

In the code: `existing.remove()` instead of `queue.remove(id)` in `apps/api/src/recheck/recheck.service.ts`; `consumeEmailToken` and `deleteUserEmailTokens` in `apps/api/src/auth/prisma-email-token.store.ts`; `listUserSessions` in `apps/api/src/auth/prisma-session.store.ts`; `webServer` in `apps/e2e/playwright.config.ts`.
