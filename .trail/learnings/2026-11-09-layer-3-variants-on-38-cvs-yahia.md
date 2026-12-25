---
title: "Layer 3 variants on 38 CVs: keep REQUIREMENT_QUERY_INSTRUCTION, its wording and the chunk size are within noise"
author: Yahia
date: 2026-11-09
branch: main
cost: { minutes: 1, tokens: 3316 }
id: l-bf3e5e67
scope: repo
status: active
src: agent
touches:
  - packages/shared/src/embedding-match.ts
---

## Decided
Same protocol as the cutoff test (leave-one-CV-out balanced accuracy, AUC, Spearman), qwen3-embedding:0.6b, constants in packages/shared/src/embedding-match.ts. Shipped setup: balanced accuracy 0.613, AUC 0.855 strong and 0.862 weak.
Removing REQUIREMENT_QUERY_INSTRUCTION drops it to 0.479 (AUC 0.759): any instruction prefix is worth about 0.13, so keep it.

## Tried and ruled out
Four other instruction wordings: all AUC 0.854 to 0.864, so the wording is not a lever. One trailing space after Query: moved balanced accuracy 0.613 to 0.639, so differences under about 0.03 are noise with 38 CVs.
Adding the Requirement keywords to the query text: 0.543, worse.
Smaller windows than CHUNK_SIZE_CHARS (800, 400, 200): AUC rises to 0.885 and 0.904 but balanced accuracy bounces 0.605 to 0.651 and Spearman falls from 0.81 to 0.76-0.79. Not a proven win, so chunkCvText was left alone.

## Watch out
test/cvs/ is gitignored: the CVs, expected-contacts.json and the scripts exist only on the owner machine. Open levers not tested: a bigger Qwen3 embedding model, experience-only chunks (students rank high because embeddings see topic not level), more labelled Jobs.
