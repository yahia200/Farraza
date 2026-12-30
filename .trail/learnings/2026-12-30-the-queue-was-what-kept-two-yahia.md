---
title: "The queue was what kept two Re-checks of one job apart, so removing it needed safer writes"
author: Yahia
date: 2026-12-30
branch: feat/workers-ai
cost: { minutes: 1, tokens: 6080 }
id: l-b732bf7d
scope: repo
status: active
src: agent
touches:
  - apps/api/src/embedding-match/embedding-match.repository.ts
  - apps/api/src/recheck/recheck.repository.ts
  - apps/api/src/applications/applications.service.ts
  - apps/api/src/recheck/recheck.constants.ts
---

## Decided
- With the background queue gone, two Re-checks of one job can overlap, and so can a Re-check and an edit of the Requirements. A result is now only replaced by one that is not older, and a failure of the embedding service never replaces a score of the same version. When two runs store the vectors of one CV at once, the first set stays.
- The embedding service is cut off after 4.5 of the submit's 5 seconds, so that "not scored" is saved before the answer goes out. After the answer the production host may give no CPU.
- A Re-check gives each Application 5 seconds with the embedding service, so one request takes about 7 seconds at most.
In the code: `saveScore` and `replaceChunkVectors` in `apps/api/src/embedding-match/embedding-match.repository.ts`, `saveResult` in `apps/api/src/recheck/recheck.repository.ts`, `EMBEDDER_LIMIT_MS` in `apps/api/src/applications/applications.service.ts`, `RECHECK_SCORING_MS` in `apps/api/src/recheck/recheck.constants.ts`.

## Tried and ruled out
- Relying on "results are overwritten, so two runs are safe", as the spec said: on real Postgres the second run failed with a unique violation in 40 of 40 races, and a failed run could replace a good score.
- A conditional update inside the ORM's upsert: the installed Prisma 8 has no such option. It is an insert-or-ignore followed by an update that carries the condition.

## Watch out
- Before removing a component, ask what it guaranteed without saying so. Here it was "one run per job". Specs on fake repositories could not show the problem; both reviews found it by reading the code.
