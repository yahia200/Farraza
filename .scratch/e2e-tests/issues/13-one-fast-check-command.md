# 13: One fast command for lint, types and the existing tests

**What to build:** `pnpm check` at the root runs lint, type checks and both existing test suites, always on a fresh build of the shared package. Story 6.

Found on 26 December 2026:

- The API tests passed on a shared build older than its source, while types failed in both apps.
- `apps/api` and `apps/web` have no `check-types` script, so `pnpm check-types` skips them. `nest build` leaves out the spec files, so nothing type-checks the API's tests.
- `turbo.json` has no `test` task.

- Add `check-types` to both apps and `test` to `turbo.json`. Both must wait for the shared package's build (`^build`). Read `node_modules/turbo/docs/` first.
- Next.js generates route types; on a fresh clone run `next typegen` first (`apps/web/node_modules/next/dist/docs/app/api-reference/cli/next.md`).
- The API's Vitest config also reads the stray `.turbo-clone-temp/` and prints an error about it. Limit it to the project if that is a small change.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Green on a clean checkout, with no `dist/` and no `.next/`
- [x] A shared change that breaks the API's types or tests is caught without building by hand. Shown once
- [x] A type error in an API spec file is caught. Shown once
- [x] A second run with no changes comes from the cache; its time is recorded
- [x] `docs/branching.md` "Check staging" uses the command

## Comments

**26 December 2026, how each box was checked**

`pnpm check` is `turbo run lint check-types test`; `check-types` and `test` wait for `^build`.

- **Clean checkout.** With `packages/shared/dist`, `apps/api/dist`, `apps/web/.next`, `next-env.d.ts` and the `.tsbuildinfo` files deleted, `pnpm check --force` passed: 8 tasks, none from the cache, 938 API and 924 shared tests, 16.7 s. Before the change, the same checkout failed 27 of 39 API spec files and `pnpm check-types` checked only the shared package.
- **A shared change is caught.** `SCREENING_RULES_LIMIT` was renamed in `packages/shared/src` only. Without a build by hand, `pnpm check --continue` failed `api#check-types` (`jobs.service.spec.ts(15,3): TS2724`), `web#check-types` and `api#test` (2 tests), while the shared tests passed. Making `isMediaContentType` always return `false` failed 28 API tests with no type error.
- **A type error in a spec file.** `const wrongType: number = 'text';` at the end of `storage.spec.ts` failed `api#check-types` only (TS2322); the 938 API tests still passed.
- **Second run.** 8 of 8 from the cache, 0.35 s in total (51 ms by Turborepo's count).
- **Old `dist/`.** With `packages/shared/dist/index.js` overwritten by hand and the sources unchanged, the cached build put the right file back.

No existing type errors turned up in the API's spec files.

**The stray `.turbo-clone-temp/`.** `vite-tsconfig-paths` now gets `projects: ['./tsconfig.json']`. The folder is empty in a worktree, so the error was reproduced with a broken `tsconfig.json` placed there: the old config prints it, the new one doesn't. Not run in the main checkout, where the real clone is.

`pnpm check` stops at the first failing task; `pnpm check --continue` shows every failure.
