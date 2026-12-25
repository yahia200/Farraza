---
title: "Layer 3: one absolute cutoff pair works across Jobs, pool-relative normalising does not help; 200-char chunks plus mean of best 2 beats the shipped chunking"
author: Yahia
date: 2026-11-18
branch: main
cost: { minutes: 15, tokens: 641233 }
id: l-1e4bd008
scope: repo
status: active
src: agent
touches:
  - apps/api/src/health/health.controller.spec.ts
  - apps/api/src/health/health.controller.ts
  - apps/api/src/health/health.module.ts
  - docs/deploy.md
  - CLAUDE.md
  - apps/api/src/config/env.schema.spec.ts
  - apps/api/src/config/env.schema.ts
  - apps/api/src/recheck/recheck.module.ts
  - apps/web/lib/cv-reader.ts
  - apps/web/package.json
---

## Decided
Tested on two Jobs (front-end, back-end) over the same 38 CVs, qwen3-embedding:0.6b, balanced accuracy of weak/related/strong against hand labels. One absolute pair of cutoffs in packages/shared/src/embedding-match.ts is enough: fit on one Job and applied to the other it scores 0.63 and 0.69, against 0.65 and 0.69 when fit on the Job itself. Score scale per band barely moves between Jobs (weak 0.395 vs 0.403, strong 0.525 vs 0.511).
The shipped chunking (CHUNK_SIZE_TOKENS 400, best chunk) is the weak part: back-end Job AUC for weak 0.72. 200-char windows with the mean of the best 2 chunks per Requirement lift both Jobs (+0.06 and +0.08 balanced accuracy, pooled 0.595 to 0.665; noise about 0.04). Its cutoffs are about 0.42 weak and 0.50 strong, not the committed 0.415 and 0.47: cutoffs and chunking must change together (0.42/0.50 on the shipped chunking scores worse, 0.548 vs 0.595). Not applied yet.

## Tried and ruled out
Per-Requirement z-score, percentile, minus the Requirement background in the pool, minus the CV own mean, minus a noise floor from 20 neutral passages: none beats absolute by more than noise. Pool-relative ones need about 20 applicants to catch up (z 0.55 at 3 applicants, 0.65 at 38, absolute 0.69). Per-CV centering is clearly worse (0.50). Shorter vectors via dimensions hurt (512 dims 0.54 vs 0.61). Keywords in the query, other instruction wordings: no gain.

## Watch out
Only two technical Jobs, one rater, same CVs: re-check on a Job with very differently worded Requirements. 200-char windows mean about 7 times more chunk vectors per CV (18 vs 2.6), and stored vectors need CHUNKER_VERSION bumped and a re-embed. Local scripts: test/cvs/software-developer/eval/ (gitignored).
