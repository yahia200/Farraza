---
title: "Replace the Strong, Related and Weak labels with a Match rank column that shows a dash for anyone not ranked"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 1, tokens: 2189 }
id: l-b83df764
scope: repo
status: active
src: agent
touches:
  - packages/shared/src/embedding-match-display.ts
  - apps/web/components/dashboard/candidates/candidate-requirements.tsx
  - packages/shared/src/match-sort.ts
  - apps/web/components/dashboard/candidates/candidates-table.tsx
---

## Decided
Yahia decided on 2026-12-30:
- Remove all three topic match labels from the candidate sheet. "Related" was right only 36% of the time, and the other two mostly repeat the keyword line.
- Add a "Match rank" column to the candidate list, with a dash for anyone not ranked. It replaces the "Sort by score" button and the scoring text in the sheet. The raw score stays hidden.
- Call it a rank, not a score: the embedding compares how close a CV's text is to the Requirements, it doesn't grade the person.
- Keep repeated text short: a dash under a column header instead of a sentence repeated on every candidate.
- The product must say that the rank is only a comparison and a suggestion.

Evidence, 38 CVs x two Jobs, 532 cells, cutoffs 0.42 and 0.50:
- Right when shown: Weak 85% of 224, Related 36% of 176, Strong 74% of 132.
- Labels that contradict the keyword check: right 5 times out of 49.
- Spearman against the marks, front-end / back-end: score 0.84 / 0.78, keyword matches 0.92 / 0.90, keywords with score as tie-break 0.93 / 0.91.

In the code: labels in `packages/shared/src/embedding-match-display.ts` and `apps/web/components/dashboard/candidates/candidate-requirements.tsx`, sort in `packages/shared/src/match-sort.ts` and `apps/web/components/dashboard/candidates/candidates-table.tsx`.

## Tried and ruled out
- Keeping only Strong and Weak: they repeat the keyword result, and mislead when they contradict it.
- A sentence in the sheet explaining a missing score: too long when seen on many candidates.
- A dash without a column: nothing on screen would say what is missing.
- Sorting by the labels instead of the raw score: front-end Spearman falls from 0.84 to 0.69.

## Watch out
- One rater (Claude), who marked the same CV text the keywords are matched on, so the marks may favour keywords. The 95% interval for keywords over score reaches zero on both Jobs.
- A rank is relative: someone is always first, even when nobody fits.
