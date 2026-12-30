---
description: The Re-check batches, and what is left of BullMQ
paths:
  - "apps/api/src/recheck/**"
  - "apps/api/src/embedding-match/**"
---

# Background work and Re-check

Nothing runs in the background any more: the API only gets CPU while it handles a request (ADR-0010), so scoring happens inside the submit (`embedding-match.md`) and a Re-check inside the requests of the open page (below). BullMQ still connects at boot, but no job is queued and there is no worker.

`@nestjs/bullmq` + `bullmq` on its PostgreSQL backend, queue tables in BullMQ's own `bullmq` schema (not in the contract; `docs/db-schema.md`). `RecheckModule` calls `setDefaultBackendFactory(createPostgresBackend)` in the `BullModule.forRootAsync` factory, because `@nestjs/bullmq` has no per-queue backend option and builds queues with `new Queue(name, options)`; the connection is `{ connectionString: QUEUE_DATABASE_URL ?? DATABASE_URL, migrate: true }` (BullMQ pins `search_path` with a startup option, which a pooled connection string such as Neon's `-pooler` host refuses with `unsupported startup parameter`, so behind a pooler `QUEUE_DATABASE_URL` is the direct one) (without `migrate: true` BullMQ only checks the schema, never creates it). The options type only models Redis, hence the `as never`. `RECHECK_QUEUE` is the queue name; only the health check and `QueueStartup` still use it. `QueueStartup` (`recheck/queue-startup.ts`) stops the boot when the queue is not connected within 30 s, because BullMQ never retries a failed first connection.

## Re-check

A run is a chain of short requests from the open page. The API stores nothing about it.

Routes under `companies/:companySlug/jobs/:jobSlug/recheck` (`RecheckController`, `CompanyMemberGuard`, so a foreign tenant's Job is 404). The shapes are in `@repo/shared` `recheck-progress.ts`.

- `GET` → `{ count, paused }`. Membership is enough, like the Job `GET`.
- `POST` (200, `JobPolicy` `update` like the Requirements `PUT`, interviewers 403) does one batch. Body: `{ after, version }`, both null to start, then those of the answer before. It answers `{ done: false, processed, after, version, left }` or `{ done: true, processed, count, paused }`, so the last batch brings the fresh count.

One batch (`RecheckService.batch`):

- It takes the Applications still behind the Job's current version in id order from the cursor `after` (raw SQL in `RecheckRepository`, because the contract has no Application back-relations to File/CvText), `RECHECK_CHUNK_SIZE` (10) at a time, and upserts their results.
- It starts no new Application after `RECHECK_BATCH_MS` (2 s), but always does at least one. The Application under way is finished, so with a slow embedder a request takes longer than that.
- The cursor counts only for its own version. After an edit the walk starts over, also when the edit landed during the batch, so a run ends with everything on the latest version.
- Each Application is tried once per run and version. That is what ends a run while the embedder is down: `embedder_failed` still needs scoring.
- Finished Applications leave the selection, so a run that was cut off is continued by the next one. Two runs at once do some work twice and do no harm: results are upserts.
- An Application that falls behind below the cursor mid-run (one moved out of Rejected, say) is left for the next Re-check. The final count shows it.

**Paused** (`Embedder.pausedUntil`, the daily limit): only the keyword step is counted and done, and no score is tried. It is asked per Application, because a pause can start mid-batch. `paused` is true only when Layer 3 is on and the Job has Requirements. It is known in memory by the instance that was refused, so another instance learns it from its own first refused call.

Specs: `recheck.service.spec.ts` (fake repository); the SQL is covered by the end-to-end tests (`background-work.spec.ts`, `races.spec.ts`).

**For a manual run.** A CV under 100 characters is `unreadable`, so test CVs need a few lines. The public submit is throttled at 5 per 10 minutes per visitor, so more than five Applications have to wait or need an API restart (the counts are in memory). The candidate pages are cached (`use cache: private`), so the web app drops that cache when a run ends (`refreshCandidates`, `web/job-settings.md`).
