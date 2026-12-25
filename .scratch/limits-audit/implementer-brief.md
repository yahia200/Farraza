# Implementer brief

Spec: `.scratch/limits-audit/spec.md`. Ticket: `.scratch/limits-audit/issues/<NN>-*.md`.
Integration branch: `feat/tighter-limits`.

## Work
- Continue on the ticket's `limits/*` branch. `pnpm install`, then `pnpm --filter @repo/shared build`.
- Build the ticket test-first (`mattpocock-skills:tdd`).
- Follow CLAUDE.md: read installed-version docs, follow repo patterns, note real choices the spec did not settle.
- "Checked by hand in the browser" is done once, after everything is merged.

## Finish
1. `pnpm build`, `pnpm lint`, `pnpm check-types`, `pnpm --filter api test`, `pnpm --filter @repo/shared test`.
2. In the ticket: tick what is really met, set `**Status:** resolved`, add `## Comments` with decisions and doc references.
3. `trail check`.
4. Commit (Conventional Commits). Stage files by name, not `git add -A`: hooks rewrite `.cto-toolkit/` and `.trail/hook.cjs`.
5. Merge `feat/tighter-limits` into the branch, resolve conflicts, re-run the checks.
