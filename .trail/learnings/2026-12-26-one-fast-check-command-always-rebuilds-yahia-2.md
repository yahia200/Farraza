---
title: "One fast check command always rebuilds the shared package first, and does not make production builds"
author: Yahia
date: 2026-12-26
branch: feat/e2e-tests
cost: { minutes: 72, tokens: 519449 }
id: l-82b120e2
scope: repo
status: active
replaces: l-b588f90c
src: agent
touches:
  - turbo.json
  - ".scratch/e2e-tests/issues/04-roles.md"
  - ".scratch/e2e-tests/issues/02-main-journey.md"
  - apps/e2e/support/browser.ts
  - apps/e2e/tests/browser.spec.ts
  - apps/e2e/tests/main-journey.spec.ts
  - apps/e2e/support/api.ts
  - apps/e2e/support/company-state.ts
  - apps/e2e/support/valid-bodies.ts
  - apps/e2e/tests/company-separation.spec.ts
---

## Decided
The fast check runs lint, type checks and the existing tests, and every type check and test waits for a current build of the shared package. Before this, the API's tests could pass on an old shared build, and nothing type-checked the API's test files. Checking staging still needs a production build as a second step, because the fast check makes none.
The end-to-end package joins the fast check with the unit tests of its own setup (name guard, lock, fake embedder). The end-to-end tests themselves never run there.

In the code: `pnpm check` = `turbo run lint check-types test`; in `turbo.json`, `check-types` and `test` depend on `^build`. Staging check: `pnpm check && pnpm build`. In `apps/e2e`, `test` is `vitest run`; the Playwright tests run through `pnpm e2e`.
The setup decides whether Postgres, storage and the test mailbox are running by asking Docker, not by trying their ports. Right after a run stops the mailbox, Docker Desktop on Windows still accepts connections on its port. The next run took it for running, never started it, and stopped after 30 seconds with "Mailpit doesn't answer".

In the code: `isPublished` in `apps/e2e/setup/containers.ts` (`docker ps --filter publish=<port>`). 25 starts right after each other: 12 failed before, 0 after.
Every end-to-end run empties the folder where the production web server keeps the pages it rendered. A real build empties it, but a build that comes out of the build cache doesn't, so pages of older code came back after a restart. A test failed on code that was already restored, and one could just as well pass on code that is broken.

In the code: `forgetRenderedPages` in `apps/e2e/scripts/run.ts` removes `apps/web/.next/server/route-cache` before Playwright starts.
The release run on an upgraded database refuses a new required column that has no default. The spec expected such a change to fail on old rows by itself. It doesn't: Prisma 8 puts an invented value (an empty text, for example) in the old rows and only prints a warning. So the run reads Prisma's plan first and stops when the plan names such a value.

In the code: `upgradeDatabase` in `apps/e2e/setup/databases.ts` reads `temporaryValues` from `prisma db update --dry-run --json`.
The race tests on real Postgres found two bugs that every unit test missed, and the owner had both fixed at once. Two sign-ups with one email: the later one now gets the normal "already exists" answer. Two Re-check starts after a finished run: both get a normal answer.
The cause was the same: check first, act later. Only the database or the queue can decide who was first, so the code has to handle its refusal.

In the code: `UsersRepository.create` answers null on a taken email; `RecheckService.start` uses `queue.remove(id)`, which reports a job that is already gone, not `job.remove()`, which throws.
When the API refuses a step that was sent without an answer, the page marks that step as required from then on, instead of only showing the API's message. The label, Skip, the check on Next and the message then all agree. The owner asked for the fix.

In the code: `nowRequired` in `apps/web/components/apply/apply-form.tsx`.
Everything slow in the end-to-end setup runs without blocking, and the run checks that it still has the lock right before anything that drops, empties or restores a database or bucket. Before, a first image download of over two minutes let a second run take the lock and drop the first one's database.

In the code: `runAsync` in `scripts/local-db.mjs`, `assertLockHeld` in `apps/e2e/setup/lock.ts`.

## Tried and ruled out
- Leaving type checks dependent only on the shared package's own type check (`^check-types`): it builds nothing, so both apps could still be checked against an old `dist/`.
- A plain `tsc --noEmit` in `apps/api`: with incremental on, it writes a build-info file into `apps/api/dist`, which `pnpm dev` and `nest build` also use. Hence `--incremental false`.
- Keeping any `test` script out of the end-to-end package, as an earlier version of this learning said: its setup has unit tests worth running on every change.
- Restarting a separate mailbox container 14 times: it never failed, because the fault was in the check before the start, not in the container.
- Only setting the error on the step: the questionnaire hides any error on a step that was skipped and isn't required, so Send looked as if it did nothing.
- Marking every step with an error as required: someone whose optional answer is too long could then no longer skip it.
- Trusting the lock for as long as its process number is alive: Windows gives a dead process's number to a new one, so an old lock could then block every run.

## Watch out
- It stops at the first failing task, which is Turborepo's default. `pnpm check --continue` shows every failure.
- Both apps now have a `check-types` script; an older learning about isolated worktrees says they have none.
- An open port on Windows with Docker Desktop doesn't prove that a container is up. Ask Docker, or wait for a real answer from the service.
- The same can mislead anyone who runs `next start` by hand after a cached `turbo run build`. Remove that folder first.
- Production gets the same made-up values when the change is applied there by hand. Read the plan's warnings.
- A release that really has to drop a column can't pass a release run, because the run never answers the question about losing data. The owner decides then.
- The first real release run says that no old data was tested: a copy exists only for a schema that the suite has already run on.
- The fake queue's remove never failed, while BullMQ's does. A fake has to refuse where the real thing refuses, or the unit tests can't see a race.
- A question that the page never had, or a CV step that was off, is still a dead end (A-31 in the audit ledger).
- A blocking call such as `execFileSync` in the setup brings the fault back, because the renewal timer can't fire during it.
- Upload a CV in a test, then wait for "Filled from your CV" before typing the contact steps. Otherwise the autofill and the test can both fill in the phone number (1 of 1,070 runs).
