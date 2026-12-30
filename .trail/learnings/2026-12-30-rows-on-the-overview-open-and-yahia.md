---
title: "Rows on the overview open and close by height, and marking everyone as seen no longer reloads the page"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 29, tokens: 322046 }
id: l-de59a830
scope: repo
status: active
src: agent
touches:
  - apps/web/components/data-table/data-table.tsx
  - packages/shared/src/overview-review.ts
  - apps/web/components/dashboard/overview/overview-review.tsx
---

## Decided
Yahia approved this on 2026-12-30. A leaving row closes while the next one opens, in New applications and in Waiting for your rating. "Mark all as seen" empties the table in the browser and reads only the two application lists again. The first load of the overview stays one request, and nothing appears by itself while the page is open (no polling: it would keep waking the API).
In the code: `apps/web/components/row-height.tsx`, `animateRows` in `apps/web/components/data-table/data-table.tsx`, `seeEveryone` in `packages/shared/src/overview-review.ts`, `markAllSeen` in `apps/web/components/dashboard/overview/overview-review.tsx`.

## Tried and ruled out
- Sliding rows with Motion's layout animation plus a container that animates its height: judged from the code, not built. The new row arrives before the old one is gone, so the table would grow and then shrink.
- Motion's `popLayout` on a table row: judged from the code, not built. An absolutely placed row loses its columns.

## Watch out
- A table row is never lower than its content, so the height is animated inside each cell, padding included.
- With ten rows leaving together, their 1px lines dropped out at the end as a 10px jump, and the headings moved sideways because columns fit their content. Hence the line that goes early and the set column widths.
- Yahia saw the skeleton of the whole overview at the end of a review. It was not reproduced in 8 review paths on the dev server and on a production build: Finish and closing the panel never read the whole overview. If it comes back, start from what was clicked just before.
