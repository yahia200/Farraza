---
title: "Quiet and recent jobs use a stored last-application date on the job, refreshed at most every 12 hours"
author: Yahia
date: 2026-12-24
branch: main
cost: { minutes: 4, tokens: 89877 }
id: l-d20b0ab8
scope: repo
status: active
src: agent
---

## Decided
The company overview no longer works out each open job's newest application by grouping every application. The job stores that date, and submit moves it only when it is empty or more than 12 hours old, so applicants to one job do not queue on the job row. The owner chose 12 hours; the date can lag by that much, which barely matters to a 14-day rule.
In the code: `jobs.last_application_at`, `LAST_APPLICATION_REFRESH_MS`, the conditional update at the end of `ApplicationsRepository.submit`, read by `OverviewRepository.findOpenJobs`.

## Tried and ruled out
An index alone on (job_id, submitted_at): the grouped max still visits every entry. Index plus a newest-one-per-job include was offered and passed over for the stored column.

## Watch out
There is no application delete; one added later must recompute the column. A database with older applications needs `apps/api/scripts/backfill-last-application-at.sql` run once after the column is added, or those jobs look quiet. Seeds that create applications directly must set the column themselves.
