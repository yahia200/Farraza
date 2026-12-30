---
title: "A review over the overview keeps which list it came from in the page address, and its saves read only the candidate again"
author: Yahia
date: 2026-12-27
branch: staging
cost: { minutes: 55, tokens: 1220901 }
id: l-ab43987c
scope: repo
status: active
src: agent
touches:
  - packages/shared/src/review-list.test.ts
  - packages/shared/src/index.ts
  - packages/shared/src/applications.ts
---

## Decided
The sheet over the company overview walks one of two lists: New applications, or Waiting for your rating. The page address says which. Someone just rated is in neither list after a reload, so nothing else can tell where they came from.
Saves in that sheet don't refresh the page. They read the one candidate again, and the lists are kept in the browser.
In the code: `list=rating` in `review-href.ts`, `followAddress` in `packages/shared/src/overview-review.ts`, `refreshAfterSave` in `app/actions/applications.ts`.

## Tried and ruled out
Working out the list from who is in it now. After rating the first of three people, a reload turned the review into New applications with that one person, and Finish said "You're all caught up" with two people still unrated. The code review found this; the browser checks before it had not reloaded after a Rating.

## Watch out
- Next.js drops what a pending Server Action would draw when the Member navigates, and refreshes afterwards only if the action revalidated something. A save followed at once by Next therefore needs its own read of the candidate.
- In `next dev`, closing the sheet can read the page twice. A production build reads it once, so count requests against a production build.
- A layout that doesn't render its page (a closed sheet) gives Next's "segment was dropped from rendering" error in development. The overview page sets `instant = false` for that; the Candidates pages of a Job gave the same message before this change.
