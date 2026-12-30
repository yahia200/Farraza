# 04: Remove the background queue

**What to build:** BullMQ and everything that exists only for it are gone. Spec: "Solution"; ADR-0010.

Remove the packages, the Re-check queue and worker, `QueueStartup`, the queue part of the health check, `QUEUE_DATABASE_URL`, and their tests, including the end-to-end test of an API that cannot reach its queue and that suite's queue database. `pg` moves to the development dependencies, because `apps/api/src/testing/recording-db.ts` uses it.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [x] A search for `bullmq` and `QUEUE_DATABASE_URL` finds only history: old ADRs, `.scratch/`, `.trail/` and migration snapshots
- [x] The health check still fails when the app database is unreachable
- [x] The production image starts without `pg` as a direct dependency (built and started once)
- [x] The re-embed command still runs
- [x] `docs/environment.md`, `docs/deploy.md`, `docs/db-schema.md`, `docs/references.md`, `CODING_STANDARDS.md`, the API guides and the `run-dev` skill no longer describe a queue
- [x] The backlog's Cloud Tasks item says that the queue is gone, and keeps the option for later work

## For the owner, in production

Drop the schema only after this ticket is deployed **and** the old revision no longer runs: an old instance creates it again when it starts. This cannot be undone. The schema holds only queue records, no candidate data.

```sql
DROP SCHEMA bullmq CASCADE;
```

Then remove `QUEUE_DATABASE_URL` from the Cloud Run service. Until then it is ignored.
