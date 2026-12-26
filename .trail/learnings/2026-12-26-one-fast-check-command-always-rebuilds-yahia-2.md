---
title: "One fast check command always rebuilds the shared package first, and does not make production builds"
author: Yahia
date: 2026-12-26
branch: feat/e2e-tests
cost: { minutes: 1, tokens: 9073 }
id: l-82b120e2
scope: repo
status: active
replaces: l-b588f90c
src: agent
touches:
  - turbo.json
---

## Decided
The fast check runs lint, type checks and the existing tests, and every type check and test waits for a current build of the shared package. Before this, the API's tests could pass on an old shared build, and nothing type-checked the API's test files. Checking staging still needs a production build as a second step, because the fast check makes none.
The end-to-end package joins the fast check with the unit tests of its own setup (name guard, lock, fake embedder). The end-to-end tests themselves never run there.

In the code: `pnpm check` = `turbo run lint check-types test`; in `turbo.json`, `check-types` and `test` depend on `^build`. Staging check: `pnpm check && pnpm build`. In `apps/e2e`, `test` is `vitest run`; the Playwright tests run through `pnpm e2e`.

## Tried and ruled out
- Leaving type checks dependent only on the shared package's own type check (`^check-types`): it builds nothing, so both apps could still be checked against an old `dist/`.
- A plain `tsc --noEmit` in `apps/api`: with incremental on, it writes a build-info file into `apps/api/dist`, which `pnpm dev` and `nest build` also use. Hence `--incremental false`.
- Keeping any `test` script out of the end-to-end package, as an earlier version of this learning said: its setup has unit tests worth running on every change.

## Watch out
- It stops at the first failing task, which is Turborepo's default. `pnpm check --continue` shows every failure.
- Both apps now have a `check-types` script; an older learning about isolated worktrees says they have none.
