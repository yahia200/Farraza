---
title: "Layer 3 now: 200-char windows, mean of best 2, cutoffs 0.42 and 0.50; one absolute cutoff pair works across Jobs, pool-relative normalising does not help"
author: Yahia
date: 2026-11-18
branch: main
cost: { minutes: 10, tokens: 99223 }
id: l-8d3eca13
scope: repo
status: active
replaces: l-1e4bd008
src: agent
touches:
  - packages/shared/src/embedding-match.test.ts
  - packages/shared/src/embedding-match.ts
  - apps/api/src/embedding-match/reembed.repository.ts
  - apps/api/src/embedding-match/reembed.service.ts
  - apps/api/src/embedding-match/reembed.service.spec.ts
  - test/cvs/software-developer/eval/l3-verify.mjs
  - test/cvs/software-developer/eval/l3-overlap.mjs
  - apps/api/src/embedding-match/embedding-match.service.ts
---

## Decided
Applied in packages/shared/src/embedding-match.ts: CHUNK_SIZE_TOKENS 50, CHUNK_OVERLAP_TOKENS 6, SCORE_TOP_CHUNKS 2, CHUNKER_VERSION 2, SCORE_WEAK_MAX 0.42, SCORE_STRONG_MIN 0.5. These must change together: the old cutoffs on the new chunking or the new ones on the old chunking both score worse.
One absolute pair of cutoffs is enough. Tested on two Jobs (front-end, back-end) over the same 38 CVs: fit on one Job and applied to the other it scores 0.63 and 0.69, against 0.65 and 0.69 fit on the Job itself. Pool-relative normalising (z-score, percentile, minus pool background, minus neutral noise floor) does not beat it by more than noise and needs about 20 applicants to catch up; minus the CV own mean is worse.
Real gain is about +0.04 balanced accuracy pooled (0.595 to 0.638; front-end 0.68, back-end 0.58), AUC for weak on the back-end Job 0.72 to 0.81. Window placement alone moves it by about 0.02 (overlaps 0 to 50: 0.62 to 0.66), so an earlier 0.664 was the lucky end.
The re-embed command (reembed.repository.ts) now also treats a scored row as stale when its chunk vectors have another chunker_version, so existing rows are re-scored by running it after deploy.

## Tried and ruled out
Shorter vectors via dimensions (512 and below) hurt. Keywords in the query, other instruction wordings, per-Requirement cutoffs: no gain.

## Watch out
Two technical Jobs, one rater, same CVs. About 7 times more chunk vectors per CV (18 against 2.6). Local scripts: test/cvs/software-developer/eval/ (gitignored).
