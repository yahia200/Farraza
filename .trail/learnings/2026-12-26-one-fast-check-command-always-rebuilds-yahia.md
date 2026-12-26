---
title: "One fast check command always rebuilds the shared package first, and does not make production builds"
author: Yahia
date: 2026-12-26
branch: feat/e2e-tests
cost: { minutes: 8, tokens: 124667 }
id: l-b588f90c
scope: repo
status: active
src: agent
touches:
  - ".scratch/e2e-tests/issues/13-one-fast-check-command.md"
  - apps/api/package.json
  - apps/api/vitest.config.ts
  - apps/web/package.json
  - docs/branching.md
  - package.json
  - turbo.json
---

## Decided
The fast check runs lint, type checks and the existing tests, and every type check and test waits for a current build of the shared package. Before this, the API's tests could pass on an old shared build, and nothing type-checked the API's test files. Checking staging still needs a production build as a second step, because the fast check makes none.

In the code: `pnpm check` = `turbo run lint check-types test`; in `turbo.json`, `check-types` and `test` depend on `^build`. Staging check: `pnpm check && pnpm build`.

## Tried and ruled out
- Leaving type checks dependent only on the shared package's own type check (`^check-types`): it builds nothing, so both apps could still be checked against an old `dist/`.
- A plain `tsc --noEmit` in `apps/api`: with incremental on, it writes a build-info file into `apps/api/dist`, which `pnpm dev` and `nest build` also use. Hence `--incremental false`.

## Watch out
- It stops at the first failing task, which is Turborepo's default. `pnpm check --continue` shows every failure.
- Any package that gets a `test` script joins the fast check, so the end-to-end package must not have one.
- Both apps now have a `check-types` script; an older learning about isolated worktrees says they have none.
