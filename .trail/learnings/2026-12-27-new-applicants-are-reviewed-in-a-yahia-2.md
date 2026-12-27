---
title: "New applicants are reviewed in a panel over the overview, and neither opening someone nor saving rereads the whole overview"
author: Yahia
date: 2026-12-27
branch: staging
cost: { minutes: 17, tokens: 205443 }
id: l-2a210c9e
scope: repo
status: active
replaces: l-f6baa2a1
src: agent
touches:
  - apps/api/src/overview/overview.repository.ts
  - apps/web/app/actions/applications.ts
  - apps/web/lib/dal.ts
---

## Decided
The owner chose this on 2026-12-27. Clicking a new applicant opens the candidate panel over the company overview. It shows the 10 newest, the separate New applications page goes, and opening someone reads only the applicant who takes their place. The list sits in a layout and only the open candidate in the page, because a layout is not rendered again when the address query changes. A save in the panel rereads only the candidate; the applications reload on their own when the panel closes and on return. Finishing a review moves the member's seen-before date, so later reads start after the reviewed people.

## Tried and ruled out
- Changing the schema, a stored counter or a per-member inbox: the index is enough once the query gets a plain date bound. An "older than" test inside an EXISTS can't choose where the index starts, so it walked past everyone opened.
- Splitting the first load into two requests: it repeats the sign-in and open-job reads.
- Next.js intercepting routes: they would also catch clicks on a job's own candidates page (read in the source, not run).
- A router refresh on the job's board after a panel save: on browser Back it still showed the old stage. Revalidating the path from an action there worked.

## Watch out
- Revalidating a path in an action renders everything on screen again, layouts included.
- On the dev server a privately cached read shows the panel one save behind; read the candidate uncached there.
- Key the panel's content by application, or a half-written note carries over to the next person.
- Finishing must check for all unseen people first, not only newer ones: a reopened job adds older ones, and moving the date would hide them.

In the code: `.scratch/new-applications-feed/spec.md` has the design and numbers (next row 18 rows read instead of 453 after 300 opened; overview 30 instead of 1,779 once the date moved); `findNewApplications` in `apps/api/src/overview/overview.repository.ts`; `revalidatePath(CANDIDATES_ROUTE, 'layout')` in `apps/web/app/actions/applications.ts`; `getApplication` in `apps/web/lib/dal.ts`.
