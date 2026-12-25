# platform

Reviewed at 9b6fb48. "Measured" numbers are local: scratch scripts outside the repo that import the built API modules, against `farraza_scale`. Nothing was measured on Cloud Run, Neon or Vercel.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| API boot (every cold start) | 0 | 0 from Prisma: `db.connect()` opens no connection (measured). BullMQ checks its schema once per queue and worker connection | none | `apps/api/src/main.ts:12`, `apps/api/src/prisma/prisma.service.ts:9`, `apps/api/src/recheck/recheck.module.ts:36`. Loading the modules alone took 2.0 to 2.6 s here (4 runs) |
| Startup probe, `GET /api/health` | 1 per attempt | 1 on `users`, plus BullMQ's job counts | none | `apps/api/src/health/health.controller.ts:25-26`. Schedule: `docs/deploy.md`, "The startup probe" |
| First query after boot | - | 2 extra (Prisma's signature check) | login on a new connection | Measured on the wire. The health route normally pays for it, not a visitor |
| Any signed-in request | - | 1 (session with its user), plus 1 where a company is in the path. At most 1 session update a minute | none | baseline `/users/me`: 1 statement, 2 rows. A connection idle for over 1 s also gets one empty query first (measured) |
| Dashboard layout, full load | 2: `/users/me`, `/companies` | 1 + 2 | none | `apps/web/app/(dashboard)/layout.tsx:63,67,72`; `apps/web/lib/dal.ts:40,96`. `getCompany` reuses the list (`dal.ts:120`) |
| Landing page, signed out | 0 | 0 | none | `apps/web/components/NavBar.tsx:11`, `apps/web/lib/dal.ts:62` |
| Landing page, signed in | 1 | 1 | none | same |
| Public job page, not in the cache | 2: branding and job | 1 + 4 | none | `apps/web/lib/public-jobs.ts:56,129`. Both without the visitor's address, see candidate 1 |
| Public job page, cached | 0 | 0 | Vercel's shared cache | `cacheLife('hours')` |
| Any Server Action through `apiFetch` | 1 or more (other units) | - | none | `apps/web/lib/api.ts:58`. No timeout of its own |

## Candidates

### 1. All public page visitors share one rate limit, so one script can take uncached job pages down for every company
- Where: `apps/web/lib/public-jobs.ts:56` (job), `:92` (job list), `:129` (branding): plain `fetch`, without `x-client-ip` and `x-internal-secret`. `apps/api/src/common/trusted-client-throttler.guard.ts:40` (falls back to `req.ip`). `apps/api/src/app.module.ts:62` (100 a minute). `apps/api/src/applications/applications.public.controller.ts:13` and `public-company.controller.ts:21,37` (no limit of their own).
- Claim: the API cannot tell visitors apart on these three reads, so it counts them together by the address of the connection, 100 a minute per route. Someone who requests 100 made-up `/{company}/{job}` addresses in a minute uses that up, and until the count expires an applicant opening a real page that is not cached gets an error page, for any company.
- Evidence: **Measured** for the guard. The app's own built `TrustedClientThrottlerGuard`, with the app's setting (100 a minute), in a throwaway Nest app with a stub route:
  - 120 reads of different made-up jobs, sent as `public-jobs.ts` sends them: 100 answered 200, 20 answered 429.
  - Then a real job of another company, sent the same way: 429.
  - The same job with the visitor's address and the secret: 200.

  **Traced** for the rest: a made-up address that fits the slug pattern reaches the API (`apps/web/app/(public)/[companySlug]/[jobSlug]/page.tsx:22`, and `[companySlug]/layout.tsx:28` for the branding). Every new address is a cache miss. A 429 is thrown (`public-jobs.ts:62-63`), and `apps/web/app` has no `error.tsx` (A-21). Pages already cached keep working.
  Not checked: which address the API sees in production. There is no `trust proxy`, so it is the last hop's, never the visitor's. If that hop varies, the shared count is split between a few addresses.
- Change: give the three public `GET` handlers a much higher `@Throttle` limit of their own. They cannot send the visitor's address, because a shared cached function may not read request headers. Submit and uploads go through `apiFetch` and keep their per-visitor limits. Cost: a flood then reaches the database with 1 to 4 small indexed reads each. A per-visitor limit for these pages would have to sit in front of the web app (Vercel's firewall), which is a setting and not code.

### 2. The documented startup probe checks every 10 s, so a cold start may keep the first visitor waiting about 10 s
- Where: `docs/deploy.md`, "The startup probe" (initial delay 0 s, period 10 s, timeout 5 s, threshold 12). Boot: `apps/api/src/main.ts:12-35`, `Dockerfile` (`CMD`).
- Claim: the first check runs when the container starts, before the API listens, so it fails, and the next one is a period later. The API scales to zero, so whoever wakes it could wait about 10 s for an API that was ready after a few.
- Evidence: **Unproven** on the deployed service.
  - Read in Google's page (https://docs.cloud.google.com/run/docs/configuring/healthchecks): the period is how often the probe runs, the initial delay is the wait before the first probe, and the container counts as ready to serve once the startup check passes.
  - Measured here: loading the API's modules takes 2.0 to 2.6 s, so a check at 0 s cannot pass.
  - Not known: whether the service uses these values, and whether Cloud Run retries inside one attempt while the port is closed. The page does not say.
  - What would settle it: after an idle period, open the service's Metrics tab and read "Container startup latency", or compare the container start and probe-succeeded times in its logs. About 10 s confirms it, about 3 s disproves it.
- Under the bar this is a wait (rule 4), and unproven waits are left out. It is listed because the check takes a minute and would affect every cold start.
- Change: if confirmed, period 2 s, timeout 2 s, threshold 60, in the console and in `docs/deploy.md`. That keeps the 120 s window. Cost: a few more health calls during boot. A database that needs over 2 s to wake fails one check and passes a later one.

## Checked and left alone

- **Database connections that died while the instance was frozen.** Tested by blocking the process for 10 s and 36 s with its connections cut. Closed connections: the next request succeeded, 13 ms in the handler. Connections that went silent: it succeeded after 5.0 s (Prisma's check gives up after 5 s and reconnects). No failed request, so no change.
- **No shutdown hook** (`main.ts` never calls `enableShutdownHooks()`): a background job running when the instance stops is cut off and has to be picked up again. Same subject as A-01, and it matters only once A-01 is settled.
- **Forms over 100 kB** cannot be saved: the 100 kB default in `body-limits.ts:34` answers 413, shown as "Something went wrong". A valid form gets there at about 26 dropdowns of 50 options each (25 of them are 101,832 bytes, the limit is 102,400). 15 dropdowns of 6 options are 9.7 kB.
- **`GET /companies` reads the whole `companies` table** (200 rows). It does not grow with the platform: with 5,000 more companies, in a rolled-back transaction, Postgres used the primary key and read 1 row.
- **Rate limit per office:** counted per route and per visitor. The 1.5 s Re-check poll is 40 a minute, so three people behind one address would have to watch runs at once.
- **Second `recheck` queue in `health.module.ts:9`:** possibly one more small connection pool. Already noted in the limits pass.
- **Node's compile cache** in the image: no gain in loading the modules here (1.9 to 2.9 s with it, 2.0 to 2.6 s without).
- **Schema:** every foreign key has an index that starts with its column. `application_events` has one on `application_id` that `(application_id, created_at)` already covers: storage only (2.5 MB at 80,000 events).
- **No timeout in `apiFetch`:** a hung API leaves the skeleton up. A timeout alone would turn that into the error page of A-21, so A-21 comes first.

## Files

| File | Read | Result |
|---|---|---|
| `Dockerfile` | in full | The documented startup probe checks every 10 s |
| `apps/api/src/app.module.ts` | in full | All public page visitors share one rate limit |
| `apps/api/src/common/body-limits.ts` | in full | nothing (forms over 100 kB: left alone) |
| `apps/api/src/common/db-errors.ts` | in full | nothing |
| `apps/api/src/common/slugify.ts` | in full | nothing |
| `apps/api/src/common/sql-params.ts` | in full | nothing |
| `apps/api/src/common/trusted-client-throttler.guard.ts` | in full | All public page visitors share one rate limit |
| `apps/api/src/common/validation-errors.ts` | in full | nothing |
| `apps/api/src/config/env.schema.ts` | in full | nothing |
| `apps/api/src/health/health.controller.ts` | in full | The documented startup probe checks every 10 s |
| `apps/api/src/health/health.module.ts` | in full | nothing (second queue: left alone) |
| `apps/api/src/main.ts` | in full | The documented startup probe checks every 10 s (shutdown hook: left alone) |
| `apps/api/src/prisma/contract.prisma` | in full | nothing |
| `apps/api/src/prisma/db.ts` | in full | nothing (dead connections tested) |
| `apps/api/src/prisma/prisma.module.ts` | in full | nothing |
| `apps/api/src/prisma/prisma.service.ts` | in full | nothing |
| `apps/web/app/(marketing)/layout.tsx` | in full | nothing |
| `apps/web/app/layout.tsx` | in full | nothing |
| `apps/web/lib/action-failure.ts` | in full | nothing |
| `apps/web/lib/api.ts` | in full | nothing (no timeout: left alone) |
| `apps/web/lib/dal.ts` | in full | nothing new (A-21 is known) |
| `apps/web/next.config.ts` | in full | nothing |
| `packages/shared/src/messages.ts` | in full | nothing |
