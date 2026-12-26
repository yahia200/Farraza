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

- [ ] Green on a clean checkout, with no `dist/` and no `.next/`
- [ ] A shared change that breaks the API's types or tests is caught without building by hand. Shown once
- [ ] A type error in an API spec file is caught. Shown once
- [ ] A second run with no changes comes from the cache; its time is recorded
- [ ] `docs/branching.md` "Check staging" uses the command

## Comments
