---
title: "CV vectors will no longer be stored, because they fill the free database and only a Re-check reuses them"
author: Yahia
date: 2026-12-31
branch: staging
cost: { minutes: 4, tokens: 35577 }
id: l-fa184292
scope: repo
status: active
replaces: l-89fa27a4
src: agent
touches:
  - docs/adr/0011-cv-vectors-are-not-stored.md
  - docs/feature-backlog.md
---

## Decided
Yahia decided on 2026-12-31 to stop storing CV vectors. Scoring makes them, saves the score and drops them. The CV file, its text, the keyword result and the score stay, so ranking does not change. Not built yet.
They are about 107 of the 114 KB an Application takes, and Requirements lock at 100 Applications, so one edit means embedding at most 99 CVs again.
In the code: `docs/adr/0011-cv-vectors-are-not-stored.md`. The other free-tier ideas (Neon capped at 0.25 CU, longer page cache, upload on Send, lower limits) are undecided, in `docs/feature-backlog.md`, "Fit more into the free tier".

## Tried and ruled out
- One byte per number: still about 27 KB a CV, and its effect on scores is untested.
- Faster queries or a daily cap on Applications: Neon bills awake time, so both save little.

## Watch out
- The re-embed command reads `chunker_version` from `cv_chunk_embeddings`. Copy it to `application_match_scores` before dropping the table.
- The daily ceilings in the backlog are simulated, not measured.
