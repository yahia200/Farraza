# 17: Verification, ledger and release

**What to build:** All 19 fixes are checked together, the audit ledger says what was fixed and where, and the release goes out with the API live before the web app.

**Blocked by:** 01 to 16

**Status:** ready-for-agent (steps marked **Owner** need the owner)

Combined branch:

- [x] Build, lint, type checks, API tests and shared tests pass
- [x] Every ticket has its browser or local results recorded; missing ones are done here
- [x] Checks that cross tickets, with the API stopped: a failed action (02, 03, 04) followed by "Try again" on a failed page (01); and a publish with a lost reply (06) shows its message in the form builder (04)
- [x] The web rules, API rules, database doc, ADR-0006 and ADR-0007 match what was built

Vercel preview (its cache was not part of the audit):

- [ ] **Owner:** approve pushing a branch for the preview, by name
- [ ] The preview's API is known before testing. No staging API exists, so check which one it calls and create no test data in production without the owner's yes
- [ ] The A-47 check from ticket 06 repeated on the preview: two companies' public pages stay cached after a sign-in elsewhere

Ledger:

- [x] Each of the 19 findings moves to Fixed with its commit

Release. A push to `main` deploys both apps (`docs/branching.md`), but A-23 and A-48 need the API live first. Vercel can hold a production build until it is promoted by hand, and promoting it does not rebuild it: https://vercel.com/docs/deployments/promoting-a-deployment#staging-and-promoting-a-production-deployment

The release also carries the row-reads work, which adds `jobs.last_application_at`, `applications.screening_rejected` and the index `applications_unseen_idx` (`docs/db-schema.md`). The new API reads and writes both columns, and `/api/health` does not check for them, so they go in before the merge. The API that is live now keeps working with them: one is nullable, the other has a default, and Prisma only warns when the database's contract signature differs (`.claude/skills/prisma-8/references/debug.md`, `CONTRACT.SIGNATURE_MISMATCH`). The database steps run from a checkout of `staging`, in PowerShell, with production's direct (unpooled) connection string in `$env:PROD_DATABASE_URL`. Flags: `prisma db update --help`, `prisma db verify --help`.

- [ ] **Owner:** preview the schema change: `pnpm --filter api exec prisma db update --db $env:PROD_DATABASE_URL --dry-run`. Expect only the two columns and the `applications` index change; stop if it lists anything else or asks about losing data. No operations means it was already applied
- [ ] **Owner:** apply it with the same command without `--dry-run`, then check it with `pnpm --filter api exec prisma db verify --db $env:PROD_DATABASE_URL`
- [ ] **Owner:** before the merge, turn off "Auto-assign Custom Production Domains" (Vercel project, Settings, Environments, Production, Branch Tracking)
- [ ] **Owner:** merge `staging` into `main` and wait until the new Cloud Run revision serves traffic
- [ ] **Owner:** promote the waiting web build, then turn the setting back on if wanted. Do it soon after the API is live: the new API has no `GET .../applications/:applicationId/files`, so until then the old web app can't show a Candidate's files
- [x] Run the two backfills on the production database. Done on 30 December 2026, after the release, with the same SQL in Neon: 2 Jobs and 1 Application changed, and a second look found nothing left. The scripts had been removed before the merge, in the belief that production was empty; it had 5 Applications
- [ ] **Owner:** only if production sets `EMBEDDING_BASE_URL` and `EMBEDDING_MODEL`: re-score existing CVs, because `CHUNKER_VERSION` went from 1 to 2. With production's environment and after `pnpm build`, run `pnpm --filter api reembed -- --dry-run` to count them, then `pnpm --filter api reembed` (`apps/api/src/embedding-match/reembed.main.ts`)
- [ ] After the release: a Move and opening a Candidate work in production
- [ ] A rollback goes the other way: the web app first, then the API. The columns stay. The old API does not maintain them, so Applications that arrive while it runs need both columns filled in after the next release (the removed scripts are in the history of `apps/api/scripts/`)

## Comments

**26 December 2026.** The combined branch is checked and the ledger is updated. Build, lint, type checks, 924 shared tests and 938 API tests pass on `6a57482`; only files under `.scratch/` changed after it. The browser checks used: production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

Cross-ticket checks, all pass: a failed Job save, a failed draft save and a failed sign-in, each followed by a page that could not load and "Try again"; and a publish with a lost reply, which shows its message in the form builder (ticket 06, step 3).

Open: everything marked **Owner**, the Vercel preview, and the check after the release. Not checked anywhere: Safari, Firefox, Google sign-in, a real mail provider and a real embedder.

**26 December 2026, later.** Comparing `staging` with `main` showed that the release steps left out the database: the two columns and index, the two backfills and the re-embed. They are added above. Not checked: whether production already has the columns, and whether it has an embedder set.
