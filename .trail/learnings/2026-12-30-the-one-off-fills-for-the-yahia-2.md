---
title: "The one-off fills for the two new columns were run in production by hand, and their scripts are gone"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 1, tokens: 4580 }
id: l-984722ed
scope: repo
status: active
replaces: l-02b68688
src: agent
---

## Decided
The two backfill scripts were removed on 2026-12-30, before the release to main, because production was believed to be empty. A look in Neon after the merge showed 5 applications. Yahia then had the same two updates run there directly: 2 jobs and 1 application changed, and a second count found nothing left. The scripts stay deleted, because production was the only database that needed them.
In the code: `backfill-last-application-at.sql` and `backfill-screening-rejected.sql`, deleted from `apps/api/scripts/` in commit 9a943cd, whose message still says that production has no applications. The columns are `jobs.last_application_at` and `applications.screening_rejected`.

## Tried and ruled out
- Taking "the database is empty" as given and deleting the scripts before looking. Count the rows in production first.
- Reading Postgres's row estimates (`pg_class.reltuples`): most tables said -1, which means never counted, not empty. Use `count(*)`.

## Watch out
- An older learning about quiet and recent jobs still says to run the first script. It only exists in Git history now: `git show 9a943cd^:apps/api/scripts/backfill-last-application-at.sql`.
- A rollback to the API from before this release leaves both columns unmaintained, so applications that arrive while it runs need both filled in afterwards.
- The health check stays green when new columns are missing. Check the schema itself before a release that adds columns: `prisma db verify`.
- Any deleted file that isn't documentation changes the end-to-end fingerprint, even an unused SQL script, so the release run has to be repeated after it.
