---
title: "The code map's caller list misses app code that uses the shared package, so search by name too before changing shared functions"
author: Yahia
date: 2026-12-07
branch: main
cost: { minutes: 12, tokens: 174996 }
id: l-140d873a
scope: repo
status: active
src: agent
touches:
  - docs/project-status.md
  - packages/shared/src/embedding-match.ts
  - apps/api/src/embedding-match/embedding-match.service.ts
  - apps/api/src/pipeline/pipeline.service.ts
  - docs/deploy.md
  - GLOSSARY.md
---

## Decided
Before changing anything exported by the shared package, do not rely on the caller list alone: also search the name across apps and packages. The list looks complete when it is not, which is how a blast radius gets missed.

In the code:
- `git grep -n "<symbol>" -- apps packages`
- Checked 2026-12-07 with trail 0.30.5, code map in sync: `trail callers` on `chunkCvText`, `scoreApplication` and `bandOf` (packages/shared/src/embedding-match.ts) listed only the shared test file. Real callers: apps/api/src/embedding-match/embedding-match.service.ts and apps/api/src/pipeline/pipeline.service.ts.

## Tried and ruled out
A stale index is not the cause: `trail status` and `trail build --check` both said in sync.

## Watch out
The likely cause is that the `@repo/shared` import resolves to the built `dist/`, so no edge is drawn. That is a guess, not confirmed. Only three functions from one file were sampled.
