# Part 4: Company overview and background work

Read only, nothing measured in this pass. Paths under `apps/api/src/` unless said. BullMQ paths are under `apps/api/node_modules/bullmq/dist/esm/` (6.9.0).

**Main point:** the limits here are mostly sensible. The real issue is not a size: with Cloud Run request-based billing, background work only runs while a request is being served (optimisation 1).

## Over-estimated defaults

| # | What (file:line) | Current | Suggested | Why | Effect on existing data/users | Confidence |
|---|---|---|---|---|---|---|
| 1 | Queue event log length (`recheck/recheck.module.ts:39`, `health/health.module.ts:9`, `embedding-match/embedding-match.module.ts:15`; default at `classes/queue.js:78`, type at `interfaces/queue-options.d.ts:94-98`) | 10,000 rows per queue (BullMQ default) | `streams.events.maxLen: 100` | Nothing reads the events (no `QueueEvents` in `apps/api/src`). Rows are only kept and trimmed. Storage only, small | Old event rows are trimmed; jobs, progress and "last run" are untouched. Set it on **both** `recheck` registrations, or the second writes 10,000 back into the queue's settings | High on behaviour, low value |
| 2 | BullMQ connection pools (`recheck/recheck.module.ts:36`) | pg default `max: 10` per Queue and Worker (`node_modules/.pnpm/pg-pool*/.../pg-pool/index.js:89`) | `max: 3` in the connection object (`PostgresPoolConfig` accepts pg pool options, `postgres/postgres-connection.d.ts`) | Workers run one job at a time. Inferred: 5 pools (2 workers, 3 queue instances) plus 2 LISTEN clients, plus Prisma's pool of 10, so about 60 possible connections from one instance. Connections open only on demand, so this is a ceiling, not current use | None | Medium (instance count is inferred); optional |

## Optimisations

### 1. A Re-check may crawl or stall in production (inferred, not tested)
- `recheck/recheck.service.ts:91-96` queues the run and returns at once. The service scales to zero and does not keep CPU allocated, so the worker only gets CPU during requests, in practice the status polls (`apps/web/components/dashboard/jobs/settings/recheck-control.tsx:30`).
- If the user leaves the Settings tab, polls stop, although the tooltip says "You can keep working" (`recheck-control.tsx:168`).
- The job lock lasts 30 s and a job may be recovered from "stalled" only once (`classes/worker.js:40`: `lockDuration: 30000`, `maxStalledCount: 1`). A run frozen for longer could be marked failed after the second time.
- Submit-time scoring has the same problem (`applications/applications.service.ts:272-292`): the job is queued just before the response, so the card can stay "Scoring..." until other traffic arrives. Only matters if Layer 3 is on in production.
- **Proposed (keeps request billing):** run a small keyword-only Re-check inside the POST (for example up to 200 applicants, about the size of one job here) and keep the queue for larger runs or Layer 3. The matcher is pure; the cost is one upsert per applicant (`recheck.service.ts:159-178`), time unmeasured.
- **Alternative:** instance-based billing (CPU always allocated). No code change, but costs more and works against scale to zero.
- Saving: reliability, and no polling for small jobs. Effort M. Trade-off: the button request takes longer; two paths to maintain.
- Do not slow the 1.5 s poll while the current setup stays: each poll is what gives the run CPU. With always-on CPU, 3 s would halve the requests.

### 2. Company overview: skip queries whose answer is already known
`overview/overview.service.ts`. Today an admin's overview runs 8 statements of its own with no auto-rejected rows, 9 with them (`.scratch/row-reads/report.md`, "Measured after the build").
- `findOpenJobIds` (`overview.repository.ts:216`) and `findOpenJobs` (`:316`) read the same open jobs; `findInterviewStageIds` (`:251`) reads them a third time for interviewers. Read once with `id` (and interview stages for interviewers).
- `hasJobs` (`overview.service.ts:101`) is already true when there is any open job; ask only when there are none.
- The three totals are only needed when the list is full: new applications (`:176-182`, fewer than 5 rows means total = rows), waiting for rating (`:206-209`, same), drafts (`:214-217`, same).
- Expected: about 8 to 3 or 4 statements for a small company. These are cheap indexed reads, so the gain is round trips, not rows. No behaviour change and no change in HTTP requests. Effort S (spec fake needs updating). Trade-off: a few reads become one after another instead of parallel.

### 3. Settings tab: two API requests for the Re-check button on every visit
- `recheck-control.tsx:100-117` calls `getRecheckCount` and `getRecheckStatus` on mount, and again after a requirements save (the `key` at `jobs/[jobSlug]/settings/page.tsx:84`). Next runs Server Actions one at a time (`apps/web/node_modules/next/dist/docs/app/guides/server-actions.md`, "Sequential dispatch on the client").
- Proposed: skip both when `job.requirementsVersion` is 0 (nothing to check), and have the status route also return the count.
- Saves 1 API request and 1 web function call per visit (2 of each with no requirements). Effort S. Trade-off: the status response does the count query on each poll unless it is only added when idle; add it only when idle.

### 4. Cold starts repeat the queue's migration check (low, unmeasured)
- `recheck/recheck.module.ts:36` sets `migrate: true`, so each Queue and Worker connection opens a transaction, takes an advisory lock, and checks the schema on first use (`postgres/postgres-connection.js` `bootstrap`, `postgres/migrator.js` `runMigrations`). Scale to zero makes cold starts common, and they are serialised by the lock.
- `health/health.module.ts:9` also registers a second `recheck` queue (inferred: a second instance and pool).
- Proposed: only if cold starts feel slow, measure first. Reusing one queue instance for health is the cheap part (S); moving the migration to deploy time is not worth it now.

## Checked and fine
- Overview list sizes (`overview/overview.ts:7-31`): 5 new, page of 25, 5 waiting, 3 recent, 5 quiet, quiet after 14 days, 5 drafts. Count cap 100 ("99+"). All sensible.
- Retries: Re-check 3 from 5 s (`recheck.service.ts:91-95`); scoring 5 from 10 s, about 2.5 min (`match-scoring.constants.ts:10-11`). Worker concurrency 1 (default).
- `RECHECK_CHUNK_SIZE` 50 and `PENDING_STALE_MINUTES` 15 (`recheck.constants.ts:4,13`).
- Retention: scoring jobs are removed when done (`match-scoring.queue.ts:43-44`). Re-check keeps one finished job per Job, which the "last run" status needs.
- Embedder timeout 60 s (`embedding/ollama-embedder.ts:49`): covers a cold model load. A hung embedder would cost up to 60 s per applicant in a Re-check; not worth changing for a dev-only setup.
- Prisma pool: max 10, connect timeout 20 s, idle 30 s (`apps/api/node_modules/@prisma/orm-postgres/dist/postgres-runtime-*.mjs:349-351`). Fine for one instance.
- Idle polling (BullMQ `drainDelay` 5 s, `stalledInterval` 30 s, `classes/worker.js:40`): the owner already dropped this (row-reads B4). Still right. No HTTP requests are involved.
- Does an idle API keep Neon awake? Probably not: without CPU the timers do not run. The open LISTEN connections should not stop Neon suspending (from memory). Unmeasured; the Neon compute activity graph would answer it.
- Health route: two tiny queries, needed by the startup probe.
- Overview refresh on browser back (`refresh-when-shown-again.tsx`) and "Load more": deliberate and reasonable.

## Questions for the owner
1. Is Layer 3 (`EMBEDDING_BASE_URL`) set in production? If yes, optimisation 1 also has to cover scoring at submit; if no, only Re-check.
2. Has a Re-check been run on production, and did it finish after leaving the Settings tab? That would confirm or drop optimisation 1.
