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

- [ ] A run upgraded from `main`'s contract is green, and its plan is in the output
- [ ] With no matching copy it says that no old data was tested
- [ ] With a copy, the `@upgrade` test sees the old Application. So that a new required column is known to be caught: add one without a default to the contract, see the run fail, and restore it
- [ ] A change that would drop a column stops the run with Prisma's question, and nothing is dropped
- [ ] It reads `origin/main` after a fetch, not the local `main`
- [ ] The kept copy is found from another worktree
- [ ] `--status` matches after a merge commit with the same files and after a change to a Markdown file, and doesn't after a change to a source file
- [ ] A failed run, a `--grep` run and a run with uncommitted source changes write no fingerprint
- [ ] `git status` is unchanged after a run
- [ ] The run time is recorded below

## Comments
