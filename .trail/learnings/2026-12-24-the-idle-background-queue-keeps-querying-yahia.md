---
title: "The idle background queue keeps querying the database, so a database billed by compute time may never sleep"
author: Yahia
date: 2026-12-24
branch: main
cost: { minutes: 3, tokens: 101221 }
id: l-335a7311
scope: repo
status: active
src: agent
touches:
  - apps/api/src/recheck/recheck.processor.ts
  - apps/api/src/embedding-match/match-scoring.processor.ts
---

## Decided
Nothing was changed or chosen yet. When picking or sizing a Postgres host, count the background queue's idle queries: an API process that stays running keeps querying even with no jobs, so a host that bills compute time or operations is used around the clock.

## Watch out
This comes from reading the installed queue library, not from measuring against a hosted database. It only applies while the API process has CPU; a host that stops the process when idle also stops the queries (and the jobs).
Raising the worker's wait and stalled-check intervals might let a serverless database sleep. That is untested, and a suspended database drops the LISTEN connection, whose rebuild may wake it again.

In the code: bullmq 6.9.0, `dist/esm/classes/worker.js`: `drainDelay` defaults to 5 s (used by `getBlockTimeout` when no delayed job is due) and `stalledInterval` to 30 s. Both are worker options; the workers are `apps/api/src/recheck/recheck.processor.ts` and `apps/api/src/embedding-match/match-scoring.processor.ts`, neither of which sets them.
