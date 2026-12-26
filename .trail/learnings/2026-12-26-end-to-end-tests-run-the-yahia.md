---
title: "End-to-end tests run the API the way production does, and a release is tested on an upgraded database with old data"
author: Yahia
date: 2026-12-26
branch: staging
cost: { minutes: 1, tokens: 2922 }
id: l-0df08f27
scope: repo
status: active
src: agent
---

## Decided
The owner reviewed the end-to-end test spec on 2026-12-26 and approved these, because the first version tested a setup that production doesn't run:
- Match scoring by embeddings is off for the suite and on only in a second pass, because production has no embedder and the Re-check queries differ. Swap this when production gets one.
- Every test runs the API in production mode on this computer, because the sign-in package refuses in-memory stores only in that mode. Never against the live site.
- Before a release the suite runs on a database upgraded from the main branch's schema, with rows in it, because a required column without a default fails only on a table with rows.
- Claude checks for a green release run of the same files before a push to main and tells the owner if there is none. Files are compared, not commits, since a merge makes a new commit.
- The helper for unfixed audit findings takes two assertions, the wrong result and the right one, because a single one that must fail also passes when the test itself is broken.
In the code: `.scratch/e2e-tests/spec.md` (D6 to D16) and ticket 15.

## Tried and ruled out
- `prisma db update --to <hash>` to build the older database: `MIGRATION.REF_NOT_FOUND`, although `migrations/snapshots/` has that contract. A second config file (`--config`) pointing at the older contract files worked.
- A Git hook that blocks a push: it would also stop small documentation pushes.
- A separate build folder for the API so `pnpm dev` can keep running: the owner doesn't need to work during a run.
- Ports and databases per worktree: a lock is enough.

## Watch out
- dotenv fills in every variable that is missing, so leaving one out doesn't switch it off while `apps/api/.env` is in the working folder. Start the API from a folder without one.
- `prisma db update` can write files under `apps/api/migrations/`; pass `--no-advance-ref` for a scratch database.
- The local `main` can be behind `origin/main`. Read the released schema from `origin/main` after a fetch.
- The upgrade was tried on empty tables only.
