---
title: New applications is an unsorted table that stacks job and date under the name when narrow
author: Yahia
date: 2026-12-23
branch: main
cost: { minutes: 8, tokens: 175896 }
id: l-2cb6f823
scope: repo
status: active
src: agent
touches:
  - apps/api/scripts/seed-landing.ts
---

## Decided
The overview's New applications and its "Show all" page are tables. Below 32rem of table width only the candidate column stays, with job title and date under the name. No sorting: the list is paged by the API, so sorting in the browser would only order the loaded rows.

## Tried and ruled out
Three wrapping columns at phone width broke names and the Rejected marker mid-word, and the generic table loading skeleton scrolled sideways.

## Watch out
The local demo company has no applications, and its seed script deletes that company's candidates before reseeding, so ask before running it just to look at a screen.

In the code: `apps/web/components/dashboard/overview/new-applications-table.tsx`, `columns.tsx` there, `NewApplicationsTableSkeleton` in `components/dashboard/skeletons.tsx`; seed is `apps/api/scripts/seed-landing.ts`.
