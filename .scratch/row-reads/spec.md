# Spec: read fewer database rows

Status: ready-for-agent

`report.md` in this folder is the analysis: what is wasteful, where, the measurements and the doc
references. This file records what the owner decided to build from it.

## In scope

A1 to A6, B1, B2, B3, C1 and the "Minor" list. Ticket files are in `issues/`.

## Out of scope

- B4 (idle queue): the API scales to zero, so the owner dropped it.
- C2 (rating and match summaries stored on `applications`; was ticket 12): dropped for now.
- "Found along the way", except the `password_hash` over-selection (ticket 01).

## Behaviour changes the owner accepted

- A tab click may briefly show a loading skeleton (no more `prefetch`).
- A New applications total above 99 is shown as "99+" and is not exact.
- Opening a candidate no longer refreshes the board behind the sheet.
- A Re-check's progress total ignores Applications submitted while it runs.
- Public page edits made outside the web app can take up to an hour to show.

Anything else that changes behaviour goes back to the owner.

## Rules for implementers

- Follow `CLAUDE.md`: read installed docs before using an API, cite the doc for each choice, follow
  the repo's patterns, and end with every file changed and why.
- The integration branch is `perf/row-reads`. Branch from it, not from `main`.
- A new worktree needs `pnpm install` and `pnpm --filter @repo/shared build`.
- The owner's dev servers are running on ports 3000 and 3001. Don't start servers on those ports,
  don't stop theirs, and don't run `docker compose up` (the containers are already running).
- Never read a `.env` file.
- A schema change follows `CLAUDE.md`, "Database": edit the contract, emit, `prisma db update` on the
  dev database, commit the emitted files and the migration snapshot and ref.
- To measure, use the local scratch database `rowreads_scale` (50k Applications, large tenant
  `company-1`): `docker compose exec -T db psql -U hiring -d rowreads_scale`. Make trial changes in a
  transaction and roll it back. It has no Prisma contract marker.
- A service spec on a hand-written fake repository cannot fail on a wrong query. Run changed queries
  against `rowreads_scale` too.
- A safety hook blocks commands that contain destructive patterns. Don't work around a block; say
  what was blocked.
- `apps/api` and `apps/web` have no `check-types` script: run `tsc --noEmit` in each you touched.
