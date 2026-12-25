# Handoff: implementing the limits spec (2026-12-25)

Spec: `spec.md`. Tickets: `issues/`. Instructions each implementer got: `implementer-brief.md`.
Skill used: `/mattpocock-skills:implement-spec`.

## State (updated 2026-12-25)

All ten tickets are finished and merged into `feat/tighter-limits`. Build, lint, type checks and tests pass, and the browser checks in the spec are done; each ticket's Comments say what was checked and fixed.

## Next

1. Merge `feat/tighter-limits` into `staging` (`docs/branching.md`), then delete the `limits/*` branches.
2. Decide whether to remove `GET .../recheck`, the count route the web app no longer calls (ticket 09).

## Setting up the other PC

`apps/api/.env` and `apps/web/.env.local` are not in git (the repo is public). Copy them across privately,
then run `pnpm install`.
