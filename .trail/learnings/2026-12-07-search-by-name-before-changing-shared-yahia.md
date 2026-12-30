---
title: "Search by name before changing shared functions, because imports by package name get no caller links"
author: Yahia
date: 2026-12-07
branch: main
cost: { minutes: 18, tokens: 52977 }
id: l-514943a6
scope: repo
status: active
replaces: l-140d873a
src: agent
touches:
  - apps/api/src/embedding-match/embedding-match.service.ts
  - apps/api/src/pipeline/pipeline.service.ts
  - packages/shared/src/embedding-match.ts
  - apps/api/src/embedding/ollama-embedder.ts
  - test/cvs/software-developer/eval/l3lib.mjs
  - test/cvs/software-developer/eval/l3-compare.mjs
  - test/cvs/software-developer/eval/l3-chunks.mjs
  - test/cvs/software-developer/eval/l3-models.mjs
---

## Decided
Before changing anything exported by the shared package, search the name across apps and packages. The caller list only links imports written as relative paths. App code imports the shared package by name, which is treated as an outside library, so those calls are missing.

In the code:
- `git grep -n "<symbol>" -- apps packages`
- Seen for `chunkCvText`, `scoreApplication` and `bandOf` from `@repo/shared`: only the shared test file was listed, while apps/api/src/embedding-match/embedding-match.service.ts and apps/api/src/pipeline/pipeline.service.ts call them.
Nothing switched. The 7.6B model beat the 0.6B one on the 12-profession synthetic set (300 chunks x 60 requirements), which is a reason to test it on real CVs next, not to change the product.

- Affects the cutoffs and `REQUIREMENT_QUERY_INSTRUCTION` in `packages/shared/src/embedding-match.ts` and the model used by `apps/api/src/embedding/ollama-embedder.ts`.
- `node .scratch/embedding-eval/run.mjs --model qwen3-embedding:latest`, report in .scratch/embedding-eval/results/
- 0.6B to 7.6B: AUC strong vs related 0.774 to 0.832; related vs weak 0.906 to 0.944; first strong hit reciprocal rank 0.746 to 0.854; strong in top 10 0.848 to 0.932; traps above the weakest strong chunk 14.0% to 9.0%.
- Vectors 4096 long instead of 1024.
Keep `qwen3-embedding:0.6b`. On the same 38 CVs and two Jobs, with the shipped scoring rule in `packages/shared/src/embedding-match.ts` and cutoffs fitted per model, the 7.6B gain is about the size of the noise (0.04).

- `test/cvs/software-developer/eval/l3-compare.mjs` (gitignored), model chosen with `L3_MODEL`.
- 0.6B to 7.6B: held-out balanced accuracy 0.598 to 0.641; best in-sample 0.649 to 0.661; AUC back-end 0.874/0.822 to 0.919/0.882, front-end about equal; Spearman 0.824 to 0.803.
Keep the shipped windows in `packages/shared/src/embedding-match.ts`. Never embed a CV as one piece: lowest on label accuracy, separation and top-ten quality with both models.

- `test/cvs/software-developer/eval/l3-chunks.mjs` (gitignored): 100 to 1600 characters and the whole CV, best 1/2/3, both models.
- 0.6B separation (AUC front-end strong, back-end non-weak): whole 0.85/0.68, 1600 0.85/0.72, 400 0.87/0.76, 200 0.89/0.82, 100 0.90/0.86.
- Ranking favours 400 characters best 3 (Spearman 0.869, expected top ten 8 of 10) over shipped 200 best 2 (0.824, 5 of 10), but separates bands worse.
- Top-ten quality from the labels (NDCG@10, both Jobs) is higher for 200 best 2 (0.928/0.957) than for the old 1600 best 1 (0.908/0.925), so the earlier worry that the new chunking ranks the top worse is not supported.
Keep `qwen3-embedding:0.6b`. Tested EmbeddingGemma 2 270m, bge-m3 and Snowflake Arctic Embed 2, each with its own prefixes, on 38 CVs and two Jobs.

- `test/cvs/software-developer/eval/l3-models.mjs` (gitignored) holds each model's prefixes. A model change also means `REQUIREMENT_QUERY_INSTRUCTION` in `packages/shared/src/embedding-match.ts` no longer fits, and the query prefix is added inside `apps/api/src/embedding/ollama-embedder.ts`.
- At 200 characters best 2, held-out label accuracy: Qwen 0.6B 0.615, Arctic 0.592, EmbeddingGemma 2 0.534, bge-m3 0.478. Back-end separation (AUC strong, non-weak): 0.87/0.82, 0.81/0.75, 0.85/0.83, 0.71/0.68.

## Tried and ruled out
The earlier guess that the built `dist/` folder was the reason is wrong: the package-name import is dropped before any folder is looked at. A full strict rebuild of the map changed nothing.
The bigger model does not fix the hard case: related vs weak inside one profession barely moved (0.724 to 0.734).
Using the 0.6B cutoffs on 7.6B is not a fair test; fit them per model.
The 7.6B model has no clear advantage at any chunk size.
bge-m3 is clearly worst. Arctic orders the front-end list a little better (Spearman 0.867 against 0.824) but separates bands worse.

## Watch out
Relative imports inside one package are linked correctly, so a short caller list can look complete.
Text and labels were written by one model with no human rater. This measures raw cosine, not the chunk scoring rule, and `SCORE_WEAK_MAX` and `SCORE_STRONG_MIN` only fit the 0.6B model.
Ranking of the front-end Job on 0.6B: 1600-character windows scored by best chunk put 7 of the expected top 10 in the top 10, the new 200-character mean-of-two puts 5, although Spearman rose 0.798 to 0.824. The 18 November retuning judged bands, not the top of the ranking. One Job, one rater, a difference of two CVs.
38 CVs, two Jobs, one rater. Held-out label accuracy swings about 0.06 between neighbouring settings, so picking the single best row out of 32 is fitting to noise.
Ranking measures differ by less than the noise between all models, so this data cannot pick a ranking winner. One rater, two technical Jobs. Rerankers and Harrier are untested (no Ollama build found).
