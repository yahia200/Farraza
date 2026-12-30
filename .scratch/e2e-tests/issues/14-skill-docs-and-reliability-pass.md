# 14: The skill, the docs and a reliability pass

**What to build:** Any later session can run the suite and explain a failure the same way, and the finished suite is shown to be stable. Stories 1, 4.

**Skill:** `.claude/skills/e2e/SKILL.md`, with the test flow and failure rules from the spec, how to write a test, and the known traps.

**Docs**

- `CLAUDE.md`: the commands, the new tools in the documentation table, and the line "There are no API e2e tests".
- `.claude/rules/api.md` and `.claude/rules/web.md`: when a change needs an E2E test and when a spec or shared test is enough.
- `docs/branching.md`: checked against what ticket 15 wrote.

**Blocked by:** 02 to 13, 15

**Status:** resolved

- [x] The full suite passes 5 times in a row in random order (`--shuffle`), with retries at 0
- [x] It passes with one worker and with the default number
- [x] The full run and `@smoke` are timed against the targets (10 and 2 minutes, build excluded). A miss is reported with the slowest tests, not hidden by dropping tests
- [x] A fresh session, given only the skill, runs the suite and correctly explains one failure planted on purpose
- [x] Works from a git worktree, with the database container started from the main checkout
- [x] API coverage of the repositories can't be read from this suite, so none is claimed

## Comments

**2026-12-26.** The skill is `.claude/skills/e2e/SKILL.md`, with `writing-tests.md` beside it for whoever writes a test. All runs were made from a git worktree on Windows 11, with nothing else heavy running.

**Runs**, retries 0, 143 tests each. "Tests" is Playwright's own time, servers starting included; "whole command" adds the database, the buckets and the build.

| Run | Tests | Whole command | Result |
|---|---|---|---|
| `--shuffle`, seed 297352425 | 82.2 s | 109 s (web app built again) | 143 passed |
| `--shuffle`, seed 354194269 | 82.6 s | 92 s | 143 passed |
| `--shuffle`, seed 171161361 | 88.6 s | 98 s | 143 passed |
| `--shuffle`, seed 834795169 | 82.3 s | 92 s | 143 passed |
| `--shuffle`, seed 796508392 | 81.8 s | 91 s | 143 passed |
| No arguments (6 workers, the default here) | 84.8 s | 94 s | 143 passed |
| `--workers=1` | 323.9 s | 333 s | 143 passed |
| `--grep "@smoke"`, three times | 14.8 to 15.4 s | 24 s | 1 passed each time |

Both targets are met: 1.5 minutes of 10 for the full run (5.4 with one worker), 15 seconds of 2 minutes for `@smoke`.

**Slowest tests** in the five shuffled runs: the main journey (10.6 to 15.3 s), "one Company's sign-in and saves leave another's pages cached" (10.5 to 12.9 s), A-37 (8.9 to 10.5 s), "an Application the embedder fails for" (7.1 to 9.8 s), A-59 (8.3 to 9.8 s). A passing `openFinding` test in the browser waits at least 5 seconds.

**One test failed in the first series, so the five runs were started again.** Before them, two shuffled runs of 142 tests were green (seeds 220812111 and 724971648), and the third (569577003) failed in "starting the first Re-check runs it once": the last run was `null` instead of three CVs. The verdict is **the test**:

- A run over three CVs takes about 50 ms. When the second call arrives after it, `RecheckService.start` finds a finished run, removes its record, finds nothing left to do and answers `{ state: 'idle', lastRun: null, count: 0 }`. `recheck.service.spec.ts` ("does not enqueue when nothing needs a Re-check") expects that answer. Everything was checked, and once.
- Made to happen on purpose: with the second call 60 ms or more late, the result was the failing one 5 of 5 times; at 0, 20 and 40 ms it was the usual one 3 of 3 times.
- The test now reads from the two answers which case it was, and expects the exact result of that case. With the second call always 80 ms late the old check fails and the new one passes. With the fixed job id removed from the built API (ticket 05), it still fails: three CVs left to check. 100 races on the unchanged API: none wrong.

**The worktree box.** Every run used `farraza-db-1` and `farraza-rustfs-1`, which were already running and kept running. Only Mailpit was started and stopped, under the main checkout's project name.

**The skill's commands were tried** on a fault planted in the web app (closing a Job no longer refreshes the Company page), from PowerShell and from Bash, and it was restored. The box about a fresh session is still open: that check is not made yet.

**Corrected in the docs**

- `.claude/rules/api.md` ("Stores") and `docs/db-schema.md` (`refresh_tokens`): in production the package asks for the stores of configured features only (`storageRequirements` in `@nestjs/authentication` 1.1.0), so not for refresh tokens or MFA.
- `CLAUDE.md` said that there are no E2E tests, and `.claude/rules/web.md` twice that the web app has no test runner. `pnpm check` was missing from the commands.
- `docs/branching.md` matches what `release.ts`, `fingerprint.ts` and `run.ts` do. Nothing to change.

**Not checked:** macOS and Linux, a computer with fewer cores or less memory, and `pnpm e2e --release` (ticket 15 did, on earlier files).

**Fresh session, 2026-12-26.** Planted on a throwaway branch, in a commit that looked like a cleanup: `findOpenJobs` (`apps/api/src/overview/overview.repository.ts`) gave `created_at` as `openedAt`, so a reopened Job counted as Quiet. Types and the 91 unit tests of the overview passed with it. A new agent, given the skill and "somebody changed the overview", ran `@smoke` and `@lists` (1 of 11 failed), repeated the test ten times (10 of 10 failed), and named the app, the commit and the line, with the ticket's rule and the stored dates as evidence. It also listed what the skill got wrong or left open; those points are fixed with the review findings.

**Code review, 2026-12-27.** Two reviews (the repo's standards, the spec) gave 17 findings, all fixed but two: the commit type `merge:`, which `staging` uses too, and the CV half of the ticket 07 fix, which was wanted. The most serious one: a run could lose its lock during a slow Docker or Git call, because a blocked process doesn't renew it. After the fixes: 1 of 1,070 failed with the changed files ten times each (A-30: the test typed the phone number while the autofill filled it in; fixed, then 30 of 30), and the full run in random order gave 143 of 143. Restoring a kept copy was tried on a throwaway database.
