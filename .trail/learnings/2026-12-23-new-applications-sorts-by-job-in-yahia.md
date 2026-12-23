---
title: "New applications sorts by job in the browser on Show all, and stacks job and date under the name when narrow"
author: Yahia
date: 2026-12-23
branch: main
cost: { minutes: 4, tokens: 40005 }
id: l-3e750094
scope: repo
status: active
replaces: l-2cb6f823
src: agent
touches:
  - packages/shared/src/applications.ts
  - apps/api/scripts/seed-landing.ts
---

## Decided
The overview's New applications and its "Show all" page are tables. Below 32rem of table width only the candidate column stays, with job title and date under the name, and the job sort button moves into that header. "Show all" sorts by job in the browser, because the user asked for browser sorting; the overview card does not sort.

## Tried and ruled out
Three wrapping columns at phone width broke names and the Rejected marker mid-word, and the generic table loading skeleton scrolled sideways.

## Watch out
The list is paged by the API, so browser sorting only orders the pages already loaded. The local demo company has no applications, and its seed script deletes that company's candidates before reseeding, so ask before running it just to look at a screen. Uncommitted server-side sorting for this list may still be in the API, unused by the web app.

In the code: `apps/web/components/dashboard/overview/new-applications-table.tsx`, `columns.tsx` there; unused server sort is `newApplicationsSortSchema` in `packages/shared/src/applications.ts` and `apps/api/src/overview/`; seed is `apps/api/scripts/seed-landing.ts`.
