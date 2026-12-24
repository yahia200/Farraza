---
title: "New applications sorts by job or date in the browser on Show all, and the server-side job sort is committed but unused"
author: Yahia
date: 2026-12-23
branch: main
cost: { minutes: 13, tokens: 253012 }
id: l-f3c39053
scope: repo
status: active
replaces: l-3e750094
src: agent
touches:
  - ".cto-toolkit/learning/patterns.jsonl"
  - apps/web/.cto-toolkit/learning/patterns.jsonl
  - apps/api/scripts/seed-wizardlly.ts
  - apps/api/src/overview/dto/new-applications-query.dto.ts
  - apps/api/src/overview/overview.controller.ts
  - apps/api/src/overview/overview.repository.ts
  - apps/api/src/overview/overview.service.spec.ts
  - apps/api/src/overview/overview.service.ts
  - apps/api/src/overview/overview.ts
  - packages/shared/src/applications.ts
---

## Decided
The "Show all" page of New applications sorts by job or by applied date in the browser, newest first to begin with, because the user asked for browser sorting. The overview card does not sort. On a narrow table both sort buttons sit in the candidate header. The API also accepts a job-title sort, committed on purpose with everything else, but the web app does not send it.

## Tried and ruled out
Three wrapping columns at phone width broke names and the Rejected marker mid-word, and the generic table loading skeleton scrolled sideways.

## Watch out
The list is paged by the API, so browser sorting only orders the pages already loaded. The unused server sort is covered only by specs with a fake repository and has not been run against a database. The API tests passed while its type check failed, so run the type check too.

In the code: `apps/web/components/dashboard/overview/new-applications-table.tsx` and `columns.tsx` there; unused server sort is `newApplicationsSortSchema` in `packages/shared/src/applications.ts` and `apps/api/src/overview/`.
