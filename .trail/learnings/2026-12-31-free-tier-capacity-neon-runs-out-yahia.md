---
title: "Free tier capacity: Neon runs out first, on awake hours each month and on stored CV vectors overall"
author: Yahia
date: 2026-12-31
branch: staging
cost: { minutes: 30, tokens: 468458 }
id: l-518fc3a2
scope: repo
status: active
src: agent
touches:
  - apps/api/src/pipeline/pipeline.repository.ts
---

## Decided
Nothing chosen yet. Capacity estimate made on 2026-12-31, answering how much the app can take before the free plans run out.
- Database storage (Neon Free, 1 GB) holds about 9,400 Applications in total, because CV vectors are about 94% of what a typical Application stores.
- Database compute (100 CU-hours a month) is about 400 awake hours at the smallest size, roughly 13 hours a day. About 100 Applications a day spread around the clock is the estimated ceiling.
- Workers AI, Cloud Run and R2 operations are far from their limits.

In the code: a temporary table shaped like `cv_chunk_embeddings` with 5,400 random 1,024-long `real[]` vectors came to 5,931 bytes per vector with indexes, so about 107 KB for a typical CV (18 windows) and 202 KB for the longest scored one (34).
Recommendation, not a decision by the owner: stay on Neon. CockroachDB has far more free room, but Prisma 8.0.1 can't create or change the schema on it, and that is Prisma's code, not a setting.
Tested on 2026-12-31 with CockroachDB v26.4.3 in Docker, the built API, and the 63 end-to-end tests that only call the API (races, limits, lists-and-counts, roles, company-separation). Postgres 17 passed 61; the other 2 need the suite's own database.

## Tried and ruled out
- Sizing from the production seed data: its CVs average 456 characters, about 7 times shorter than real ones, so it understates storage.
- `prisma db update` as shipped stops at once: it sets `lc_monetary` to C, which CockroachDB refuses. Behind that are four more: `hashtext()` and `row_security_active()` don't exist, a parameter without a type in `has_column_privilege`, and the custom-setting probe.
- With all five patched in memory it still fails. CockroachDB sorts NULLs first in an ascending index and can't create NULLS LAST, so Prisma's check of each index never matches.
- READ COMMITTED does not avoid the write conflicts. Two applications to one job at the same moment: about half got a 500; ten at once: 86%. Postgres: none.

## Watch out
- Vercel Hobby is for personal, non-commercial use only by its terms.
- Upload cleanup does not exist, so abandoned files count against the 10 GB of R2, which is shared with other projects on the same account.
- Not measured: requests per page on Vercel, Cloud Run seconds per submit, and the size of real CV files. The Vercel plan and mail provider in use were not confirmed.
- With CockroachDB's default `autocommit_before_ddl=on`, a failed `db update` left 28 tables while Prisma said "The failed apply changed nothing". With it off and SERIALIZABLE, the rollback was clean. READ COMMITTED refuses schema changes in a transaction.
- With a retry of the transaction on SQLSTATE 40001, and `RETURNING 1` in the insert of `markSeen` (apps/api/src/pipeline/pipeline.repository.ts), the tests matched Postgres and no application failed, but ten at once took about 950 ms against 41 ms.
- `ALTER DATABASE ... SET` does not reach the root user: test settings with another user.
- `real[]` takes 8 bytes a number there: a 1,024-long vector is about 8.3 KB, against 5.9 KB in Postgres.
- Not tested: CockroachDB Cloud itself, request units, the web app.
