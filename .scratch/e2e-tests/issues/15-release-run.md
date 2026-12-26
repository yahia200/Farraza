# 15: A release run on an upgraded database

**What to build:** `pnpm e2e --release` tests the new version on a database upgraded from what `main` has, with old data in it. `pnpm e2e --status` says whether the current files have passed it. Story 17. Spec: "Release run", decisions D8, D14 and D15.

- **The old database:** the kept copy whose `storageHash` matches `origin/main`'s contract, or an empty one built from that contract through a second Prisma config file. `--to <hash>` doesn't work; the spec says what was tried.
- **The upgrade:** show the plan, apply it with `--db` and `--no-advance-ref`, then `prisma db verify`. A question about losing data stops the run.
- **The `@upgrade` test:** sign in to an old Company, open its overview and its board, and see its Application there.
- **The kept copy:** after a green full run, `pg_dump` of `farraza_e2e` into `.e2e/` of the main checkout, with the old Company's sign-in. One per `storageHash`; a new one replaces it.
- **The fingerprint** of the tested files, and `--status`.
- **Docs:** `docs/branching.md`, "Check `staging`" and "Urgent fixes": the release run, `--status` before any push to `main`, and that Claude tells the owner when there is no match but doesn't block.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [x] A run upgraded from `main`'s contract is green, and its plan is in the output
- [x] With no matching copy it says that no old data was tested
- [x] With a copy, the `@upgrade` test sees the old Application. So that a new required column is known to be caught: add one without a default to the contract, see the run fail, and restore it
- [x] A change that would drop a column stops the run with Prisma's question, and nothing is dropped
- [x] It reads `origin/main` after a fetch, not the local `main`
- [x] The kept copy is found from another worktree
- [x] `--status` matches after a merge commit with the same files and after a change to a Markdown file, and doesn't after a change to a source file
- [x] A failed run, a `--grep` run and a run with uncommitted source changes write no fingerprint
- [x] `git status` is unchanged after a run
- [x] The run time is recorded below

## Comments

**2026-12-26.** `apps/e2e/setup/release.ts` (the upgraded database, the kept copies, the record behind `--status`), `setup/fingerprint.ts`, `setup/old-company.ts`, and the upgrade, dump and restore in `setup/databases.ts`. Each of those refuses a name that isn't an E2E one before it does anything. `tests/upgrade.spec.ts` holds the `@upgrade` test, and a `@setup` test that leaves a Company for the next release run.

**Run time.** 54 s with 73 tests and the builds from Turborepo's cache: 9 s for the old database and the upgrade, 41 s for the tests. A build without the cache was not timed.

**Tried with old data.** No checkout with `main`'s contract has the E2E suite yet, so there was no real copy to start from. For the trial, `main`'s `apps/api`, `apps/web` and `packages` were put in this worktree and 7 of the tests ran on them, with a temporary change in `run.ts` that kept the copy. The upgrade from that copy to `staging`'s contract was then green three times, `@upgrade` included. The trial copy is deleted.

**A new required column doesn't fail by itself.** The spec expected it to work on an empty table and fail on a full one. Prisma 8 doesn't fail: it puts an invented value (`''` for text) in the old rows and prints a warning. So `upgradeDatabase` reads `temporaryValues` from `prisma db update --dry-run --json` and stops when there is one. Prisma reports it for an empty table too, so it is caught without a copy as well.

**Only a run with nothing added counts.** `pnpm e2e --release` with any other argument, `--no-build` included, writes no fingerprint and keeps no copy: any argument for Playwright could leave a test out, and an old build isn't these files.

**Broken to see each check fail** (since restored)

| Check | Broken | Result |
|---|---|---|
| `@upgrade`, overview | The new column `screening_rejected` defaults to `true`, and New applications leaves those rows out | `@upgrade` fails, `@smoke` stays green: only old rows are hit |
| `@upgrade`, board | The same default, and the board leaves those rows out | `@upgrade` fails on the board, `@smoke` stays green |
| New required column | `Company.motto String` in the contract | Stops: "Company.motto ('')". Nothing applied |
| Dropped column | `Company.brandColor` removed | Stops with Prisma's `CLI.CONSENT_REQUIRED`. `brand_color` and the 9 old Applications are still there, and no other step of the plan was applied |
| Refused names (unit) | The name check removed | All 5 fail |
| Fingerprint (unit) | Markdown counts; content left out; staged files left out | The matching tests fail |
| Shared folder (unit) | The worktree's own Git folder | Fails |

**`--status`** was also tried by hand: it matches after a Markdown change and after a real merge commit with the same files, and doesn't after a change to `apps/api/src/main.ts`, committed or not. The record stayed as it was after a failed run, a `--grep` run and a green run with an uncommitted source change.

**From another worktree** was checked with a unit test on a throwaway repo with two worktrees (`setup/shared-folder.test.ts`), and by this worktree reading a copy from the main checkout. Two worktrees of this repo were not tried.

**Good to know**

- The first release run after this merges says "No old data was tested". The copy it keeps fits `main` once `staging` is released, so the next one has old data.
- A release that really has to drop a column can't pass: the run never answers Prisma's question. The owner decides then, as with a push without a match.
- An upgraded database is copied too, so it grows by one suite per release run on the same schema. It is 1.3 MB now. An ordinary full run starts it afresh.
