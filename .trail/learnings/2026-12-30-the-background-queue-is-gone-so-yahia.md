---
title: "The background queue is gone, so an idle API no longer queries the database"
author: Yahia
date: 2026-12-30
branch: worktree-agent-a718dc2c5e003cfad
cost: { minutes: 5, tokens: 25959 }
id: l-9906c6d3
scope: repo
status: active
replaces: l-335a7311
src: agent
touches:
  - apps/api/src/recheck/recheck.module.ts
  - apps/api/src/health/health.controller.ts
---

## Decided
The queue library was removed on 2026-12-30, because the host gives the API CPU only while it answers a request, so queued work stalled. When picking or sizing a Postgres host, idle queue queries no longer count.

## Watch out
The old library kept its own schema in the same database. An older API that starts again creates that schema again, so drop it only after no old version can start: `DROP SCHEMA bullmq CASCADE;`.
That an idle API sends no queries comes from reading the code: it has no timer or worker left. It was not measured on a hosted database.
