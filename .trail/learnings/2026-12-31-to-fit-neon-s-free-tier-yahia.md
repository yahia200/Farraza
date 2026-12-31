---
title: "To fit Neon's free tier, cut what wakes the database and stop keeping CV vectors; faster queries and daily caps do little"
author: Yahia
date: 2026-12-31
branch: staging
cost: { minutes: 4, tokens: 278868 }
id: l-89fa27a4
scope: repo
status: active
src: agent
touches:
  - apps/web/lib/public-jobs.ts
---

## Decided
Recommendation from 2026-12-31, not yet chosen by the owner. Neon Free bills awake time at compute size, so the number of separate wake-ups matters, not query speed.
- In December the project used 2.9 of 100 CU-hours: 11.5 awake hours at 0.253 CU on average, so it almost never grew past the smallest size. Making queries faster would save almost nothing.
- Order: cap autoscaling at 0.25 CU (it is 2), keep public pages cached for longer, stop storing CV vectors, then lower limits that bound storage. Uploading files only when the applicant sends the form is a later option.
- Vectors are reused only by a Re-check. A Job's Requirements lock at 100 Applications, so after that they are mostly dead weight. Embedding again costs about 1 to 2 of 10,000 free neurons per CV.

In the code: `cacheLife('hours')` in apps/web/lib/public-jobs.ts makes a visit after an hour query the database, per open job. Use `max` for found results only and keep `hours` for null. `cv_chunk_embeddings` is written by `replaceChunkVectors`; the re-embed command reads `chunker_version` from it, so that must move to `application_match_scores` first. Requirement vectors of old versions are never deleted.

## Tried and ruled out
- A cap on Applications per day: a burst costs about the same awake time as a few, so it turns people away and saves little.
- Storing vectors as one byte per number: 1,562 against 5,931 bytes per vector measured locally, but not storing them saves more.

## Watch out
- Ceilings are simulated, not measured: about 50 Applications a day now, 130 with the longer cache, 220 with uploads at send too. Assumes 10 active jobs, 5 page views per Application, 5 minutes between upload and send, 1 hour of dashboard use a day. The earlier figure of 100 a day left out the hourly page refreshes.
- All branches of the Neon project share the 100 CU-hours.
- The full API audit was not run for this; only its ledger was used.
