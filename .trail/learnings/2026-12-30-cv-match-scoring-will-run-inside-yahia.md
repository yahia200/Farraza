---
title: "CV match scoring will run inside the submit request on Cloudflare Workers AI, and the background queue goes away"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 3, tokens: 23907 }
id: l-dec6c99a
scope: repo
status: active
src: agent
touches:
  - docs/adr/0010-workers-ai-in-production-and-scoring-inside-requests.md
  - apps/api/src/embedding/create-embedder.ts
  - apps/api/src/applications/applications.service.ts
  - apps/api/src/recheck/recheck.service.ts
---

## Decided
Yahia chose Cloudflare Workers AI for production CV matching, because it hosts the same model used in development, so the tuned cutoffs carry over. Scoring runs inside the submit request, limited to 5 seconds, because the production host gives the server CPU only while a request is open. Re-check becomes short requests driven by the open page, which tells the manager to keep it open. The background queue is removed. When the free daily allowance runs out, controls that need it are disabled with the reason in a tooltip instead of showing an error. Yahia tests the real model in production, since there are no users yet.
In the code: nothing is built yet; docs/adr/0010-workers-ai-in-production-and-scoring-inside-requests.md and .scratch/workers-ai/ hold the decision and six tickets. Production model: @cf/qwen/qwen3-embedding-0.6b.

## Tried and ruled out
- Paying for a server that keeps its CPU between requests: offered as the smallest change, but Yahia preferred scoring during submit.
- Keeping the queue as a fallback: its delayed retries need the same CPU that isn't there.
- Cloudflare's own instruction field and its OpenAI-style address: how the instruction is combined with the text is not documented, and the cutoffs were tuned with our exact wording.

## Watch out
- Setting the embedding variables in production before the first ticket is deployed makes the current code treat Cloudflare as Ollama, so every Application ends as not scored.
- Next.js runs a browser's Server Actions one at a time, so a long Re-check batch would hold up a Save on the same page. That is why a batch is about 2 seconds.
- Cloudflare takes at most 32 texts per call, and does not document the vector length or whether vectors are normalised. No live call has been made.
- Drop the queue's production tables only after the old server version has stopped, or it creates them again.
