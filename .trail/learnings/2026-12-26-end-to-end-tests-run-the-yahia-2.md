---
title: "End-to-end tests run the API in production mode with match scoring always on, and a release is tested on an upgraded database with old data"
author: Yahia
date: 2026-12-26
branch: staging
cost: { minutes: 1, tokens: 7972 }
id: l-2f4a3121
scope: repo
status: active
replaces: l-0df08f27
src: agent
---

## Decided
The owner approved these on 2026-12-26 while reviewing the end-to-end test spec:
- Embedding match scoring is always on in the suite, with a fake embedder. The owner said to assume it is always on, so there is one pass.
- Every test runs the API in production mode on this computer, because the sign-in package refuses in-memory stores only in that mode. Never against the live site.
- Before a release the suite runs on a database upgraded from the main branch's schema, with rows in it, because a required column without a default fails only on a table with rows.
- Claude checks for a green release run of the same files before a push to main and tells the owner if there is none. Files are compared, not commits, since a merge makes a new commit.
- The helper for unfixed audit findings takes two assertions, the wrong result and the right one, because a single one that must fail also passes when the test itself is broken.
In the code: `.scratch/e2e-tests/spec.md` (D6 to D16) and ticket 15.

## Tried and ruled out
- A second pass with match scoring off: approved first, then dropped by the owner the same day.
- `prisma db update --to <hash>` to build the older database: `MIGRATION.REF_NOT_FOUND`, although `migrations/snapshots/` has that contract. A second config file (`--config`) pointing at the older contract files worked.
- A Git hook that blocks a push: it would also stop small documentation pushes.
- A separate build folder for the API, or ports per worktree: the owner doesn't need to work during a run, and a lock is enough.

## Watch out
- With match scoring off, Re-check uses other queries, and this suite doesn't run them.
- dotenv fills in every variable that is missing. Start the API from a folder without a `.env`.
- `prisma db update` can write files under `apps/api/migrations/`; pass `--no-advance-ref` for a scratch database.
- Read the released schema from `origin/main` after a fetch; the local `main` can be behind.
- The upgrade was tried on empty tables only.
