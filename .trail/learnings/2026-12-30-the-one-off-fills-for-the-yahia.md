---
title: "The one-off fills for the two new columns were removed, because production had no applications yet"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 27, tokens: 208297 }
id: l-02b68688
scope: repo
status: active
src: agent
touches:
  - ".scratch/audit-fixes/issues/17-verification-ledger-and-release.md"
  - docs/db-schema/applications.md
  - docs/db-schema/jobs-and-forms.md
  - apps/web/components/dashboard/overview/review-sheet.tsx
  - apps/web/components/ui/toast.tsx
---

## Decided
Yahia had both backfill scripts removed on 2026-12-30, before the release to main, because the production database is empty and there were no old rows to fill in. Emptiness is Yahia's statement; it was not checked in the database before the merge.
In the code: `backfill-last-application-at.sql` and `backfill-screening-rejected.sql`, deleted from `apps/api/scripts/` in commit 9a943cd. The columns are `jobs.last_application_at` and `applications.screening_rejected`.

## Watch out
- An older learning about quiet and recent jobs still says to run the first script. It only exists in Git history now: `git show 9a943cd^:apps/api/scripts/backfill-last-application-at.sql`.
- A rollback to the API from before this release leaves both columns unmaintained. Applications that arrive while it runs need both filled in afterwards, so the scripts would be needed again.
- The health check only asks whether the database answers. It stays green when the new columns are missing, so check the schema itself before a release that adds columns: `prisma db verify`.
- Any deleted file that isn't documentation changes the end-to-end fingerprint, even an unused SQL script, so the release run has to be repeated after it.
