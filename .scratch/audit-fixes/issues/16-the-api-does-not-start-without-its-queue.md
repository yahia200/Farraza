# 16: The API doesn't start without its queue

**What to build:** An API instance that can't reach the queue when it starts stops, so the host starts a new one. Today it keeps running, and Re-checks and match scoring stop silently for good. Finding A-32. Spec story 35.

At startup the API waits until both queues (Re-check and match scoring) and both of their workers are connected. A failure stops the boot. The accepted cost: the API does not start while the queue's database is down.

The health check may hold its own handle on the Re-check queue. Check whether it is a separate connection. The startup probe already asks it, so it is not one of the four.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] API tests: startup fails when any one of the two queues and two workers fails, and passes when all are ready
- [x] Local check: the API exits with a clear error when the queue's database is stopped, and the next start works once it is back; results recorded below
- [x] It works with Layer 3 off, as in production
- [x] The re-embed command, which registers no queue, still runs
- [x] ADR-0007 has a short note that startup waits for the queue, in the same commit

## Comments

**2026-12-25, implementer.** Built: `QueueStartup` in `apps/api/src/recheck/queue-startup.ts`. No Postgres was available, so everything that needs a working queue database is left to the verifier and those boxes stay open.

**How the wait behaves (installed `bullmq` 6.9.0, `@nestjs/bullmq` 12.1.0).** `waitUntilReady()` on a queue or worker returns the result of its first connection, kept for good (`postgres-connection.js`, `waitUntilReady`). A refused connection rejects at once. It can also hang: the pool has no connection time limit unless one is set, and `migrate: true` waits for a database lock. So each of the four gets 30 seconds. That is room for a suspended database to wake and for BullMQ's first migration, and well inside the 120 seconds of the startup probe in `docs/deploy.md`.

**Hook.** `onApplicationBootstrap`. `@nestjs/bullmq` creates the workers in `onModuleInit` (`bull.registrar.js`), and Nest's `listen()` runs `init()`, with every bootstrap hook, before it opens the port (`nest-application.js`).

**The health check's handle is a separate connection.** `HealthModule` has its own `BullModule.registerQueue({ name: RECHECK_QUEUE })`. Nest identifies such a module by its object (`by-reference-module-opaque-key-factory.js`), so it builds a second `Queue`, and every `Queue` opens its own pool: `new PostgresConnection(opts.connection)` in `bullmq/dist/esm/postgres/create-postgres-backend.js`. Checked in the running container: different `Queue` object, different `pg.Pool`. It is not one of the four.

**Measured without Postgres** (built API, Layer 3 off, explicit environment, no `.env`):

| Start | Result |
|---|---|
| `node dist/main.js`, app and queue databases on unused ports | exit 1, `The API cannot start: the match scoring queue did not connect (ECONNREFUSED)` |
| Real `AppModule` with only Prisma replaced, queue database accepts and never answers | exit 1 after 30.0 s, `... the Re-check queue did not connect (no answer in 30 seconds)`, port never opened |
| Same, queue database refused, `QueueStartup` removed (the old behaviour) | the API listens |
| `reembed.main.js --dry-run`, no database at all | exit 0, "Layer 3 is off", so its context starts without a queue |

The named part is whichever fails first, so it can differ between runs.

**For the verifier (needs Postgres; API only, no browser).** Use a throwaway database with the tables in it, `EMBEDDING_BASE_URL` and `EMBEDDING_MODEL` unset, `PORT` 3101 or higher, and the API built.

1. `DATABASE_URL` correct, `QUEUE_DATABASE_URL` on an unused port, `node dist/main.js`. Expected: exit code 1 within seconds and the message above; nothing listens. Proves the `Promise.all` in `QueueStartup.onApplicationBootstrap`.
2. The same command with `QUEUE_DATABASE_URL` correct. Expected: "Nest application successfully started" and `GET /api/health` answers 200 `OK`. Proves that a later start works, and that all four connect with Layer 3 off.
3. On that instance start a Re-check on a Job with Applications behind its Requirements. Expected: the status goes to `running`, then `idle` with the count at 0. Proves that the queue and worker waited for are the ones in use.
4. Start it once on an empty queue schema (drop the `bullmq` schema of the throwaway database first). Expected: it starts, and the schema is there again. Proves that the first migration fits in the 30 seconds.
5. With `EMBEDDING_BASE_URL` and `EMBEDDING_MODEL` set and an embedder running, `node dist/embedding-match/reembed.main.js --dry-run`. Expected: it prints the counts and exits 0.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

| Step | Result |
|---|---|
| Queue database unreachable | exit 1 after 1.5 seconds: `The API cannot start: the match scoring queue did not connect (ECONNREFUSED)` |
| Queue database back, Layer 3 off | starts, health answers 200 |
| No `bullmq` schema | starts in 2 seconds, its 15 tables are created |
| Re-check on 2 Applications | `running`, then `idle` with 0 left |
| `reembed.main.js --dry-run` | exit 0 with Layer 3 off, and with a small stand-in for the embedder (Ollama was not running here) |
