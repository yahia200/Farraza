---
name: e2e
description: Farraza's end-to-end suite (`pnpm e2e`, Playwright, `apps/e2e`). Use to check a finished feature or an urgent fix, before `staging` goes to `main` or anything is pushed to `main`, when an E2E run fails, and to write or change an E2E test.
---

# E2E

`pnpm e2e` rebuilds a throwaway database and buckets, builds both apps, runs them for real (production mode, Postgres, RustFS, Mailpit, a fake embedder), runs Playwright against them, and stops what it started. It reads no `.env` file and never touches development data. It needs Docker, a finished `pnpm install`, and nothing on port 3001.

Writing or changing a test: read [`writing-tests.md`](writing-tests.md) first.

## 1. Choose the run

| When | Run |
|---|---|
| Every change | `pnpm check` (lint, types, unit tests; no E2E) |
| A feature is finished, or an urgent fix | `pnpm e2e --grep "@smoke\|@<area>"` |
| `staging` is about to go to `main` | `pnpm e2e --release`, with everything committed |
| Before any push to `main` | `pnpm e2e --status` |

- **Areas** are the tags in the tests: `git grep -hoE "tag: '@[a-z-]+'" apps/e2e/tests`. Run every area the change can reach.
- **Whether a change needs a new E2E test** is decided in `.claude/rules/api.md` ("Which test a change needs") and `.claude/rules/web.md` (same heading).
- **`--release`** upgrades a database from `origin/main`'s contract, with old rows when a kept copy fits, and runs everything on it. **`--status`** exits 0 when the current files are the ones that last passed a release run. No match, or "no old data was tested", goes to the owner, who decides whether to push. What stops a release run, and what it doesn't cover: `docs/branching.md`.
- Every other argument goes to `playwright test`. `--no-build` skips the build: only for a change inside `apps/e2e`, because the apps then run as last built.

## 2. Run it

Run it in the background: a full run takes minutes.

- **Exit code 75**: another run holds the lock, which covers every worktree. Wait and try again: `until pnpm e2e <args>; [ $? -ne 75 ]; do sleep 15; done` in Bash. That run belongs to someone else, so leave it and its lock alone.
- **"Something is running on port 3001"**: the owner's `pnpm dev`. Ask them to stop it.
- **From a git worktree** it works the same: it uses the containers of the main checkout and leaves them running. `pnpm install` there changes a tracked file under `.claude/`; undo that with `git checkout -- .claude`.

Done when you have the exit code and the counts. `did not run` and `skipped` are not passes.

## 3. Explain every failure

Retries are 0 on purpose. A test that fails once in ten is a failure, and a later green run explains nothing.

**a. Save the evidence before you run anything again.** The next run empties `apps/e2e/test-results/`, and any worktree's run overwrites the server logs. Copy both to your scratchpad:

- `apps/e2e/test-results/`: `results.json` (each test's error, and the attachments' paths), and a folder per failed test with `trace.zip` and `test-failed-1.png`.
- `.e2e/logs/` **in the main checkout**: `api.log`, `web.log`.

**b. Read it**, in this order: the error in `results.json`, the screenshot, the trace, then the server logs. From `apps/e2e`, `pnpm exec playwright trace open <trace.zip>`, then `trace actions`, `trace errors`, `trace requests --failed`, `trace snapshot <action-id>`, and `trace close`. A trace shows the browser only. For the web app's calls to the API, and for an API test, read `api.log`.

**c. Run that test alone, ten times**: `pnpm e2e --no-build --grep "<title>" --repeat-each=10`. Ten failures mean a real change in behaviour. Some mean timing, or something it shares with other tests. None means that it needs the other tests around it: repeat the whole run with its order (`--shuffle=<seed>`, printed on the "Running" line) and the same `--workers`.

**d. Give the verdict**, with the evidence that rules the other two out:

| Verdict | It is this when | Then |
|---|---|---|
| **The app** | A person or caller really gets the wrong result, by the ticket, `GLOSSARY.md` or the spec | Report it before you change anything |
| **The test** | The app did the right thing and the test looked too early, at the wrong element, or for something that was changed on purpose | Fix the test |
| **The setup** | A server, container, build or helper broke: a run that stops before the first test, many unrelated failures, connection errors | Fix the setup |

Name the cause down to the line: compare `git log -p` and `git diff` of the code behind the failing step with what the evidence shows, uncommitted changes included. "Probably flaky" is not a verdict.

Known already: `openFinding` tests are problems that the ledger (`.scratch/api-audit/ledger.md`) holds. "A-37 looks fixed" is good news: follow what the message says. Two more app faults wait for the owner, in the Comments of tickets 07 and 08 (`.scratch/e2e-tests/issues/`).

**e. Fix the cause.** A check stays as strict as it was: no `skip`, no retry, no longer time limit, no weaker assertion to get to green. When the expected behaviour really changed, change the test and name that change in your summary. Then run the test ten times again, and its area once.

Done when every failure has a verdict, a cause and its evidence.

## 4. Report

Say which run it was, the counts and the time, each failure with its verdict, and what the run did not cover. This suite measures no code coverage, so claim none.
