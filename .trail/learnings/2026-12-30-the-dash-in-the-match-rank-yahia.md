---
title: "The dash in the Match rank column says why a candidate has no rank, one reason at a time"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 11, tokens: 144292 }
id: l-35facfba
scope: repo
status: active
src: agent
touches:
  - "apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/layout.tsx"
  - apps/web/components/dashboard/candidates/candidates-table.tsx
  - apps/web/components/dashboard/candidates/candidates-views.tsx
  - apps/web/components/dashboard/candidates/stage-filter.tsx
  - apps/web/components/dashboard/skeletons.tsx
  - apps/api/src/pipeline/match-rank.ts
  - packages/shared/src/match-rank-display.ts
  - apps/web/components/dashboard/candidates/match-rank.tsx
---

## Decided
Yahia decided on 2026-12-30:
- Every "–" in the Match rank column has a tooltip with the reason. This reverses the first design, where only the column header explained the one case a member can act on.
- Closed candidates get their own words: "Rejected / Hired / Withdrawn candidates are not ranked.", not one shared "only active candidates" line.
- Only the first reason that applies is shown: closed, then a CV problem, then a Re-check needed, then "not available yet". A Re-check can't help someone whose CV can't be read, so that comes first.
- Causes on our side (no score yet, missing counts) share one general text, because a Re-check fixes only some of them.

In the code: `rankableOrReason` in `apps/api/src/pipeline/match-rank.ts`, texts in `packages/shared/src/match-rank-display.ts`, tooltip in `apps/web/components/dashboard/candidates/match-rank.tsx`.

## Tried and ruled out
- Putting the reason inside `matchRank` as a union: it would break the column's "– stays last" sorting, and a web app of before would misread it if the API were released first. A separate `notRankedReason` field avoids both.

## Watch out
- A CV file can have no text row (uploaded before CVs were read). It counts as "could not be read", never as "No CV."
