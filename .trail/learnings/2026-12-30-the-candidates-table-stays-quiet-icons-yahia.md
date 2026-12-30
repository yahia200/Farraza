---
title: "The candidates table stays quiet: icons instead of badges, faint row colours, and columns no wider than needed"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 21, tokens: 273268 }
id: l-9a022a9c
scope: repo
status: active
src: agent
touches:
  - "apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/layout.tsx"
  - apps/web/components/dashboard/candidates/candidates-table.tsx
  - apps/web/components/dashboard/candidates/candidates-views.tsx
  - apps/web/components/dashboard/candidates/stage-filter.tsx
  - apps/web/components/dashboard/skeletons.tsx
---

## Decided
Yahia decided on 2026-12-30, for the candidates table:
- Flagged and Missing must-have show as an icon alone, beside the name and email, not under them and not as coloured badges with words. The words and the reasons are in the tooltip.
- A rejected candidate's whole row is faintly red and a hired one's faintly green. It must not be distracting.
- Question columns are only as wide as their content, and their headers are cut shorter than the answers.

The board cards and the overview list keep the badges with words; only the table was asked for.

In the code: `iconOnly` on `FlagMarker` and `MissedMustHaveMarker`, drawn by `IconMarker` (`tooltip-marker.tsx`); `STATUS_ROW_TINTS` in `candidates-table.tsx`; `HIGHLIGHT_HEADER_WIDTH` and `HIGHLIGHT_ANSWER_WIDTH` in `columns.tsx`.

## Tried and ruled out
- Badges under the email, then beside it stacked, then side by side with wrapping: each was replaced at Yahia's request, ending with icons alone.
- A stronger row colour in the dark theme (8% instead of 5%): it stood out too much on a sample.

## Watch out
- At 10% the red in the light theme takes the grey email text below 4.5:1 contrast. 5%, and 8% on hover, stay above it.
- A row colour needs its own hover colour, or the table's grey hover replaces it.
- An icon alone needs an accessible name. Tooltips don't open on touch, so on a phone the reasons are only in the candidate's panel.
