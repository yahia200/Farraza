---
title: "Keep Qwen over EmbeddingGemma 2 for CV matching: its labels are more accurate by more than chance, and the lower price saves nothing"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 10, tokens: 63232 }
id: l-e9c2702a
scope: repo
status: active
src: agent
touches:
  - packages/shared/src/embedding-match.ts
  - apps/api/src/embedding/cloudflare-embedder.ts
  - apps/api/src/embedding/ollama-embedder.ts
  - apps/api/src/embedding/embedding-io.ts
  - packages/shared/src/cv-text.ts
---

## Decided
Recommendation, not yet confirmed by the owner: keep the Qwen model. This repeats the 7 December comparison and adds what it lacked: a noise check and the 12-profession set.

In the code (cutoffs in `packages/shared/src/embedding-match.ts`, model called by `apps/api/src/embedding/cloudflare-embedder.ts` and `apps/api/src/embedding/ollama-embedder.ts`). qwen3-embedding:0.6b against embeddinggemma-2:270m, both Q8_0 in Ollama, 200-character windows, mean of best 2, cutoffs fitted per model leaving the scored CV out, 38 CVs x two Jobs, 532 cells, 1000 paired bootstrap draws over CVs:
- Held-out label accuracy 0.615 against 0.534, difference -0.080, 95% interval -0.132 to -0.030.
- AUC non-weak vs weak: front-end 0.921 against 0.860 (interval excludes zero), back-end 0.822 against 0.829 (tie). AUC strong vs rest: 0.02 lower on both Jobs, inside the noise.
- 12-profession synthetic set: a tie. Strong vs related 0.774 against 0.746, related vs weak 0.906 against 0.899, first strong reciprocal rank 0.746 against 0.744.
- Same embedding speed locally (about 6 s for all CVs). Vectors 768 long instead of 1024.
Yahia said on 2026-12-30 that the price per token does not matter, staying in the free tier does. Qwen fits, so the recommendation to keep it stands (he has not confirmed the model choice).

In the code (`apps/api/src/embedding/cloudflare-embedder.ts`, `CV_TEXT_CAP` in `packages/shared/src/cv-text.ts`): 10,000 free neurons a day.
- Typical CV, average of the 38 test CVs: 993 tokens, 1.07 neurons on Qwen, about 9,300 CVs a day. EmbeddingGemma 2: 1,134 tokens with its prefix, about 57,000 a day.
- CV at the 50,000 character cap, calculated: about 590 a day on Qwen, 3,600 on EmbeddingGemma 2.
- A Re-check reuses stored CV vectors, so it only embeds changed Requirements.
Yahia chose on 2026-12-30 to cut only what is scored, not what is stored. This replaces the figures of 590 (Qwen) and 3,600 (EmbeddingGemma 2) full-length CVs a day above.

In the code: `SCORED_CV_CHARS` 6,000 and `CHUNKER_VERSION` 3 in `packages/shared/src/embedding-match.ts`. That is 34 windows, about 1,840 tokens, 1.98 neurons on Qwen. On the 38 CVs, 2 of 532 labels change at the app's cutoffs.

## Tried and ruled out
Other EmbeddingGemma 2 task prefixes (question answering, fact checking, sentence similarity) and no prefix: none reaches Qwen on label accuracy (0.513 to 0.567).
Switching to EmbeddingGemma 2 for its 7 times lower price: the extra room is not needed, and it labels CVs less accurately.
Lowering `CV_TEXT_CAP` in `packages/shared/src/cv-text.ts` to 6,000: keyword matching reads that text, and one of the two test CVs over 6,000 characters would lose a keyword it contains.

## Watch out
EmbeddingGemma 2 packs its scores together: its best cutoffs are 0.674 and 0.694, so Related is 0.02 wide, against 0.07 for Qwen. Its documents need a prefix too ("title: none | text: "), which `apps/api/src/embedding/embedding-io.ts` does not add.
One rater, two technical Jobs, no Arabic CVs. Cloudflare serves a multimodal EmbeddingGemma 2, and only the local 270M text version was tested.
Past the limit the Free plan refuses calls until 00:00 UTC; the Paid plan bills them. The submit limit (5 per 10 minutes) lets one visitor sending maximum-length CVs use up the day in about 20 hours.
Tokens were counted in local Ollama on English CVs. No live Cloudflare call has confirmed them, and Arabic may use more.
5,000 holds at average English density. Text as dense as the densest test CV (82 tokens a window, not 54) gives about 3,300 full-length CVs a day.
