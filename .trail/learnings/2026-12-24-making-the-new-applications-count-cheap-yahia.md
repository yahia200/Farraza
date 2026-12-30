---
title: Making the new-applications count cheap needs a stored screening flag before an index; an index alone makes it worse
author: Yahia
date: 2026-12-24
branch: main
cost: { minutes: 1, tokens: 7787 }
id: l-1266d1c8
scope: repo
status: active
src: agent
---

## Decided
The recommended way to make the unseen-applications query cheap is one change holding three things: a stored "rejected by screening" boolean on the application, a company condition on the open-job check, and a covering index. Whether to do it is the owner's call. The job tabs and view toggle prefetch links multiply API requests about threefold on a production build.

## Tried and ruled out
An index on company and submitted date without the stored flag: the planner then hashes the event subqueries across the whole platform and reads far more rows. Board pagination at a few hundred applications per job: a page of 50 plus stage counts reads more rows than the whole list.

## Watch out
The open-job relation filter has no company condition, so it reads every company's jobs; a tiny dev database hides this.

In the code: full numbers in `.scratch/row-reads/report.md`; `OverviewRepository.unseen`, `job-tabs.tsx`, `candidates-view-toggle.tsx`.
