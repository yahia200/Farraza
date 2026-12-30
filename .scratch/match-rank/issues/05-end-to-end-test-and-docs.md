# 05: End-to-end test and the remaining docs

**What to build:** One end-to-end test of the whole feature, and docs that describe the product as it now is. Spec: "Testing Decisions" (seam 4), "Docs", "Release order".

**Blocked by:** 03, 04

**Status:** resolved (the steps under "Release" are open and are the owner's)

- [x] One new end-to-end test: Applications with different keyword matches show the right ranks; sorting by the header orders them with "–" last; after the Requirements change the ranks are "–" until a Re-check. Type-checked and linted, not run: the owner runs the suite only before a push to `main`
- [x] **Match rank** is in `GLOSSARY.md`. Avoid: score, rating, grade
- [x] ADR-0008's line that says bands leave the API, the backlog's Layer 3 and pagination items, and its item on saying that the rank is a suggestion match what was built
- [x] A note at the top of the Layer 3 spec points to this spec
- [x] Nothing outside history (`.trail/`, resolved tickets, snapshots) still describes the labels, the cutoffs or "Sort by score" as current
- [x] The release order of the spec is written where the owner will look when releasing, with the script's name. Correct its step 4: after a rollback, empty all counts first (the statement is in the header of `fill-matched-counts.sql`), then run the script, because an old Re-check leaves wrong counts that are not empty

## Release

Every step is the **owner's**, to approve and do one by one. The database steps run from a checkout of `staging`, in PowerShell, with production's direct (unpooled) connection string in `$env:PROD_DATABASE_URL`, as in the last release (`.scratch/audit-fixes/issues/17-verification-ledger-and-release.md`). Flags: `prisma db update --help`, `prisma db verify --help`.

The order matters twice. The columns go in first, because the new API reads and writes them and `/api/health` doesn't check for them. The web app goes live before the API: the web app of today fails to open a scored candidate on the new API (`detail.embeddingMatch.requirements.map` in `lib/dal.ts` on `main`), while the new web app works with the old API and only has no Match rank column yet.

- [ ] Before the merge: `pnpm e2e --release` on `staging`, then `pnpm e2e --status` (`docs/branching.md`). It is the first run of the new end-to-end test
- [ ] Preview the schema change: `pnpm --filter api exec prisma db update --db $env:PROD_DATABASE_URL --dry-run`. Expect only the columns `must_haves_matched` and `nice_to_haves_matched` and the check `application_requirement_results_matched_counts`, all on `application_requirement_results`. Stop if it lists anything else or asks about losing data
- [ ] Apply it with the same command without `--dry-run`, then check it with `pnpm --filter api exec prisma db verify --db $env:PROD_DATABASE_URL`. The API that is live keeps working: both columns may be empty
- [ ] Hold the API back, because a push to `main` deploys both apps: in Cloud Build, Triggers, disable `api-main-change` from the menu of its row (https://docs.cloud.google.com/build/docs/automating-builds/create-manage-triggers)
- [ ] Merge `staging` into `main` and wait until the new web build is the current one in Vercel. If "Auto-assign Custom Production Domains" is still off from the last release, promote the build by hand (https://vercel.com/docs/deployments/promoting-a-deployment#staging-and-promoting-a-production-deployment)
- [ ] Release the API: enable the trigger again, then start it on `main` with **Run** (same Cloud Build page). Wait until the new Cloud Run revision serves all traffic
- [ ] Fill in the counts: run `apps/api/scripts/fill-matched-counts.sql` once on production. Only after the step before: the old API writes rows with empty counts. A second run must change 0 rows. What is still empty afterwards has lost its Requirements version, and a Re-check fixes it: `SELECT count(*) FROM application_requirement_results WHERE must_haves_matched IS NULL;`
- [ ] Only if production sets `EMBEDDING_PROVIDER`: re-embed, because `CHUNKER_VERSION` went from 2 to 3 and scores of two versions don't compare. After `pnpm build`, with production's environment, `pnpm --filter api reembed -- --dry-run` to count them, then `pnpm --filter api reembed` (`.claude/rules/api/embedding-match.md`). Every variable of the API has to be set in that shell, and no `apps/api/.env` may be there: it fills in whatever the shell lacks, and an `EMBEDDING_BASE_URL` in it stops the command. Until this is done only the order among equal keyword results is affected
- [ ] Afterwards, in production: a Job with Requirements shows the Match rank column with ranks, both tooltips open, and a candidate that was scored before the release opens

**Rollback.** The other way round: the API first (Cloud Run, traffic back to the revision before: https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration), then the web app (Vercel, Instant Rollback). The columns stay. A Re-check by the old API replaces a row's results and leaves its old counts, so that row is wrong but not empty, and the fill script changes only empty rows. So after the next release of the new API:

1. Empty all counts: `UPDATE application_requirement_results SET must_haves_matched = NULL, nice_to_haves_matched = NULL;` (also in the header of the script). Everyone shows "–" until the next step
2. Run `fill-matched-counts.sql`
3. Run the re-embed command again: the old API scored with `CHUNKER_VERSION` 2

## Comments

**2026-12-30**

- The end-to-end test is in `apps/e2e/tests/background-work.spec.ts` ("the table ranks by must-haves, …"), with the tag `@background`. It is type-checked and linted, never run, so nobody has seen it pass or fail yet. Every locator and text was checked by reading the components. When it first runs, prove that it can fail (`writing-tests.md`), for example by swapping the first two lines of `compare` in `apps/api/src/pipeline/match-rank.ts`, then run it ten times.
- `requirement()` in `apps/e2e/support/data.ts` takes a `tier` now.
- Both claims behind "web app first" were checked in the code: `origin/main`'s `lib/dal.ts` maps `requirements` with no fallback, and the new one takes a missing `matchRank` as "no column" and never reads `embeddingMatch`. Not tried with the two versions running.
- Not checked: that Cloud Build's **Run** starts a disabled trigger (the page doesn't say), hence "enable it again" first.
- Also corrected, because they described the labels as current: `layers.md`, the cutoff section of `layer3-embeddings-notes.md`, ADR-0010, and the production test in `.scratch/workers-ai/issues/06-switch-on-and-test-in-production.md`, which now uses a Job without keywords to see whether scoring worked.
