---
title: "Loading one more new application after one is seen needs a small API limit and an overview that stays open, not a schema change"
author: Yahia
date: 2026-12-27
branch: staging
cost: { minutes: 2, tokens: 199089 }
id: l-f33aaf86
scope: repo
status: active
src: agent
touches:
  - apps/api/src/overview/overview.ts
  - ".scratch/row-reads/report.md"
---

## Decided
Nothing is built or approved yet; this is the recommendation given to the owner, who asked for the 10 newest plus the total, then one more row each time one is seen, without reloading the list. Show 10 rows, and let the existing "Show all" read take an optional row limit so the web app can ask only for the rows it is missing. The full reload comes from the web app: opening a candidate leaves the overview, and coming back reads all of it again. So an API change alone does not stop it; the candidate has to open in a panel over the overview.

## Tried and ruled out
Reasoned from the code and earlier measurements, not run:
- A schema change (a per-member inbox table or a stored counter): the unseen query already has its index and was measured as cheap, and a stored copy would need updating on every submit, move, job close or reopen, and role change.
- Having the "mark as seen" call return the next row: it ties the pipeline module to the overview list.
- Holding a page of 25 spare rows in the browser needs no endpoint change and is the fallback, but spare rows can go stale.

## Watch out
- The total stops at 100 ("99+"), so the browser cannot count down from it. Either it stays until the next overview load or the API returns a fresh total. The owner has not chosen.
- Two quick opens can ask for rows after the same application, so skip duplicates by id.
- For interviewers, a newly loaded row may already be listed under Waiting for your rating.
- A page that reads the open candidate from the address probably reads the overview again on each change; a layout should not. Not measured.

In the code: `NEW_APPLICATIONS_SHOWN` in `apps/api/src/overview/overview.ts`; `GET .../overview/new-applications?after=<id>` and `dto/new-applications-query.dto.ts`; `applications_unseen_idx`; `refresh-when-shown-again.tsx`; spec in `.scratch/new-applications-feed/spec.md`, whose "No API or database change" line this would replace; measurements in `.scratch/row-reads/report.md`.
