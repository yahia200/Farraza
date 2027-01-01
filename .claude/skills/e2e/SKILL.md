---
name: e2e
description: Farraza's end-to-end suite (`pnpm e2e`, Playwright, `apps/e2e`). Use to check a finished feature or an urgent fix, before `staging` goes to `main` or anything is pushed to `main`, when an E2E run fails, and to write or change an E2E test.
---

# E2E

`pnpm e2e` rebuilds a throwaway database and buckets, builds both apps, runs them for real (production mode, Postgres, RustFS, Mailpit, a fake embedder), runs Playwright against them, and stops what it started. It passes every setting itself and never touches development data: the API and Prisma don't load `apps/api/.env`, and although Next.js loads `apps/web/.env.local`, the only variables the web app reads (`API_URL`, `INTERNAL_API_SECRET`, `CONTACT_EMAIL`) are passed, and a passed variable wins. It needs Docker, a finished `pnpm install`, and nothing on port 3001.

Two APIs run on the same database. The main one, which the web app uses, has a number of Companies (`MAX_COMPANIES`) that no run reaches. The second one (`full-api`, port 3111) has 0, so for it the Beta is always full; only tests call it, with `person.api.onFullBeta()`.

Writing or changing a test: read [`writing-tests.md`](writing-tests.md) first.

## 1. Choose the run

Run E2E **once, when the code changes are done**. While you work, `pnpm check` is the test of each step. Repeat a test ten times only when you wrote or fixed that test.

- Every change on the way: `pnpm check` (lint, types, unit tests; no E2E).
- A feature is finished, or an urgent fix: `pnpm e2e --grep "@smoke|@<area>"`.
- `staging` is about to go to `main`: `pnpm e2e --release`, with everything committed.
- Before any push to `main`: `pnpm e2e --status`.

What to know about them:

- **Areas** are the tags of the tests. Run every area the change can reach:
  - `@smoke`: the main journey, from sign-up to a hired Candidate.
  - `@auth`: sign-in, sessions, password reset, email verification, who may create a Company.
  - `@apply`: the apply form: every question type, required answers, CV upload and autofill.
  - `@public-pages`: a change shows at once on the cached Company page and apply page.
  - `@lists`: New applications, Unseen, Waiting for your rating, what the board and its counts show, the candidate filters.
  - `@background`: Requirement results, match scores, Match ranks, Re-check.
  - `@roles`: what each role may do, by route and on screen.
  - `@separation`: signed-out visitors and other Companies get nothing, on every route.
  - `@limits`: the rate limits, for each visitor.
  - `@races`: two calls at the same moment.
  - `@stale-screens`: saving or moving from a page that someone else has made old.
  - `@failed-calls`: calls that fail, are slow or lose their reply, and how many calls a page makes.
  - `@findings`: known app faults that are still open.
  - `@setup`: the suite's own servers, visitors and data.
  - `@upgrade`: old data after a schema change. Runs only with `--release`.
- **Whether a change needs a new E2E test** is decided in `.claude/rules/api.md` ("Which test a change needs") and `.claude/rules/web.md` (same heading).
- **`--release`** upgrades a database from `origin/main`'s contract, with old rows when a kept copy fits, and runs everything on it. **`--status`** exits 0 when the current files are the ones that last passed a release run. No match, or "no old data was tested", goes to the owner, who decides whether to push. What stops a release run, and what it doesn't cover: `docs/branching.md`.
- Every other argument goes to `playwright test`. `--no-build` runs the apps as last built in this checkout: for a change inside `apps/e2e` only, or when these same files were just built.

## 2. Run it

A full run takes about two minutes, `@smoke` alone half a minute, and the first build and Chromium's download come on top.

- **Exit code 75**: another run holds the lock, which covers every worktree. Wait and try again, in Bash: `while pnpm e2e <args>; code=$?; [ $code -eq 75 ]; do sleep 15; done; (exit $code)`. It ends with the exit code of the run. That run belongs to someone else, so leave it and its lock alone.
- **"Something is running on port 3001"**: the owner's `pnpm dev`. Ask them to stop it.
- **From a git worktree** it works the same: it uses the containers of the main checkout and leaves them running. `pnpm install` there changes one tracked file; undo that with `git checkout -- .claude/skills/.gitignore`.

Done when you have the exit code and the counts. `did not run` and `skipped` are not passes.

## 3. Explain every failure

Retries are 0 on purpose. A test that fails once in ten is a failure, and a later green run explains nothing.

**a. Save the evidence before you run anything again.** The next run empties `apps/e2e/test-results/`, and any worktree's run overwrites the server logs. Copy both to your scratchpad:

- `apps/e2e/test-results/`: `results.json` (each test's error, and the attachments' paths), and a folder per failed test with `trace.zip`, `error-context.md` (what was on the page, as text) and a screenshot per open page.
- `.e2e/logs/` **in the main checkout**: `api.log`, `full-api.log` (the second API) and `web.log`, which are the last run's. Any other file there can be from an older run.

**b. Read it**, in this order: the error in `results.json`, `error-context.md` and the screenshots, the trace, then the server logs. From `apps/e2e`, `pnpm exec playwright trace open <trace.zip>`, then `trace actions`, `trace errors`, `trace requests --failed`, `trace snapshot <action-id>`, and `trace close`. The trace knows only what the browser did, and the server logs hold start-up, warnings and errors, not each call. To see which calls the web app made, run the test again with `faults.watch(...)` in it for a moment.

A test that only calls the API has no screenshot and an almost empty trace. Go from its error (the route, the expected and the received answer) to the diff of that route's code, and to the rows, which stay until the next run. Reading them is fine once the run has ended:

```bash
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' farraza-db-1 psql -U hiring -d farraza_e2e -c 'SELECT …'
```

Keep `-d farraza_e2e`: the development database is on the same server. If the run stopped the container, start it first with `docker start farraza-db-1`. Tables and columns: `docs/db-schema.md`.

**c. Run that test alone, ten times**: `pnpm e2e --no-build <file>.spec.ts:<line> --repeat-each=10`. Ten failures mean a real change in behaviour. Some mean timing, or something it shares with other tests. None means that it needs a busy computer or the other tests: form a hypothesis from the evidence and make it happen on purpose, such as a delay before one of two calls. You have the cause when that gives the same error every time. The order of a shuffled run can be repeated with `--shuffle=<seed>` (printed on the "Running" line).

**d. Give the verdict**, with the evidence that rules the other two out:

| Verdict | It is this when | Then |
|---|---|---|
| **The app** | A person or caller really gets the wrong result, by the ticket (`.scratch/<feature>/issues/`), `GLOSSARY.md` or the spec | Report it, and change app code only when the owner says so |
| **The test** | The app did the right thing and the test looked too early, at the wrong element, or for something that was changed on purpose | Fix the test |
| **The setup** | A server, container, build or helper broke: a run that stops before the first test, many unrelated failures, connection errors | Fix the setup |

Name the cause down to the line: compare `git log -p` and `git diff` of the code behind the failing step with what the evidence shows, uncommitted changes included. "Probably flaky" is not a verdict.

Look in the ledger of known app faults (`.scratch/api-audit/ledger.md`) before you call one new. An `openFinding` test that says "A-37 looks fixed" is good news: do what the message says.

**e. Fix the cause**, when it is the test or the setup. A fault of the app is fixed after the owner's answer to your report, and its test stays red until then. A check stays as strict as it was: no `skip`, no retry, no longer time limit, no weaker assertion to get to green. When the expected behaviour really changed, change the test and name that change in your summary. Then run the test ten times again, and its area once.

Done when every failure has a verdict, a cause and its evidence.

## 4. Report

Say which run it was, the counts and the time, each failure with its verdict, and what the run did not cover. This suite measures no code coverage, so claim none.
