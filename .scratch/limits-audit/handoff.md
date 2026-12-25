# Handoff: implementing the limits spec (2026-12-25)

Spec: `spec.md`. Tickets: `issues/`. Instructions each implementer got: `implementer-brief.md`.
Skill used: `/mattpocock-skills:implement-spec`.

## State

- Integration branch: `feat/tighter-limits` (from `staging` plus the spec). No ticket is merged into it yet.
- Each ticket has its own branch with one `wip` commit. The agents were interrupted, so this work is
  unfinished and unverified: checks have not been confirmed to pass.

| Ticket | Branch |
|---|---|
| 01 | `limits/01-tighter-long-answer-limit` |
| 02 | `limits/02-one-kind-per-file-question` |
| 03 | `limits/03-playback-links-and-google-limit` |
| 04 | `limits/04-no-api-call-signed-out` |
| 05 | `limits/05` |
| 06 | `limits/06-save-button-for-ratings` |
| 07 | `limits/07-viewer-id` |
| 08 | `limits/08-fewer-reads-on-overview` |
| 09 | `limits/09-recheck-one-request` |
| 10 | `limits/10-faster-file-checks` |

## Next

1. Finish each branch against its ticket, following the finish steps in `implementer-brief.md`.
2. Merge each into `feat/tighter-limits`. Expect conflicts in `.claude/rules/*.md`, `docs/db-schema.md`,
   `pipeline.service.ts` and the form-field files.
3. Code review, then the browser checks in the spec.

## Setting up the other PC

`apps/api/.env` and `apps/web/.env.local` are not in git (the repo is public). Copy them across privately,
then run `pnpm install`.
