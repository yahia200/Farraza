# platform

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Cold start (first request after scale to zero) | 1 waits | `/api/health`: 1 to the app database (measured), plus the queue counts and the queue's schema check | Startup probe | Boot loads 2,165 modules, 1.6 to 2.5 s for the import alone on a busy dev PC (measured). `main.ts:12-35`, `prisma.service.ts:8-10`, `health.controller.ts:25-26`, probe settings in `docs/deploy.md:9-22` |
| Every signed-in request | 1 | 1 (session with its user), plus 1 for the membership on company routes | None | Limiter in memory first: `app.module.ts:62,65`, `trusted-client-throttler.guard.ts:37-53`. Baseline: `/users/me` 1 statement, `/companies` 2 |
| Full load of any dashboard page | `users/me` + `companies` + the page's own | 1 + 2 + the page's | None | `(dashboard)/layout.tsx:63,67,72`, `dal.ts:40-111` |
| Move between dashboard pages | `companies` + the page's own | 2 + the page's | None | Layout is kept; `getCompany` reads the list again (`dal.ts:120-126`) |
| A save that revalidates | the write + `users/me` + `companies` + the page's | | None | For example `app/actions/applications.ts:298,346`, `jobs.ts:94,218-219` |
| Landing page | 0 signed out, 1 with a session cookie | 0 or 1 | None | `NavBar.tsx:11`, `dal.ts:61-64` |
| Public pages | 0 on a cache hit; else branding + listing or job | 1 + 2, or 1 + 4 | None | `lib/public-jobs.ts:56,92,129` calls `fetch` directly, with neither the visitor's address nor the secret |
| Sign-up | 1 | Several | SMTP, awaited | `credentials.service.ts:22-27`, transport built in `app.module.ts:52-59` |
| Forgot password | 1 | 0 before the answer; the rest after it | SMTP, after the answer | `password-reset.controller.ts:23-28` |
| Instance stop | None | None | None | `main.ts` has no `enableShutdownHooks()`; see "Checked and left alone" |

## Candidates

### The password reset email is only looked up and sent after the response, when Cloud Run gives no CPU
- Where: `apps/api/src/auth/password-reset.controller.ts:23-28`, `apps/api/src/auth/password-recovery.service.ts:25-27`, `apps/web/app/actions/password-reset.ts:37-49`, `apps/api/node_modules/@nestjs/authentication/dist/account/password-reset.service.js:117-123,240-269`
- Claim: "Forgot password" answers 202 and does the account lookup, the token insert and the SMTP exchange afterwards. On a service with no CPU between requests the email can wait until some other request wakes the instance, or be lost with it, while the page already says "Check your email".
- Evidence: **Traced; the delay itself is unproven.** The package runs the work in `setImmediate` after `request()` returns, and the handler returns `void`. The web action makes no further API call after the 202. Google: with request-based billing "CPU is only allocated during request processing" (https://docs.cloud.google.com/run/docs/configuring/billing-settings), and after the response CPU is "disabled or severely limited" (https://docs.cloud.google.com/run/docs/tips/general). The owner said on 2026-12-24 that CPU is not always allocated (memory note; the live setting was not checked). Same cause as A-01, but a different feature, and here someone is locked out. **Test that settles it:** on the deployed app, with nobody else using it, ask for a reset, open nothing else, and compare the time of the request with the time the mail arrives.
- Change: hold the 202 for a fixed time (about 2 s) after starting the work, the same for every address. That gives the work CPU without showing which addresses have an account. Cost: the form takes 2 s, and a mail server slower than that still has the problem. Instance-based billing would fix this and A-01 together, but costs more.

### The documented startup probe looks once every 10 seconds, so a cold start is likely to take at least 10 seconds
- Where: `docs/deploy.md:15-18,21`, `apps/api/src/health/health.controller.ts:8-14`, `apps/api/src/main.ts:35`
- Claim: The first probe runs at 0 s, before the API can be listening, and the next one is at 10 s. The visitor who wakes the API then waits about 10 s even if it was ready after 3 s.
- Evidence: **Traced, with the boot part measured.** Importing `dist/app.module.js` takes 1.6 to 2.5 s here (8 runs, busy machine), before Nest starts and connects, so a probe at 0 s cannot pass. Google's page: the container is ready for traffic "once the startup check passes", and the period is how often the probe is performed, from 1 s up (https://docs.cloud.google.com/run/docs/configuring/healthchecks). **Not seen:** whether production uses these documented values, and whether Cloud Run retries a refused connection sooner than the period (the page does not say). The "Container startup latency" graph of the service settles both: a cluster just above 10 s confirms it.
- Change: period 2 s, timeout 2 s, failure threshold 60, in the console and in `docs/deploy.md`. The 120 s window stays the same. Cost: a few more tiny health reads per cold start. The timeout may not exceed the period, so a first check that waits on a sleeping database fails once and is tried again 2 s later.

### When a call fails outright, several forms say nothing and others replace the whole page
- Where: `apps/web/lib/api.ts:86` (`fetch` rejects and nothing turns that into a failure).
  - Inside a transition or `useActionState`: `components/dashboard/jobs/form-builder/form-builder.tsx:170,195`, `components/dashboard/members/member-actions.tsx:66,78`, `components/dashboard/nav-user.tsx:67`, `components/onboarding/onboarding-choice.tsx:135`
  - Inside `form.handleSubmit`: `components/auth/sign-in-form.tsx:31`, `sign-up-form.tsx:31`, `forgot-password-form.tsx:43`, `reset-password-form.tsx:32`, `components/dashboard/jobs/job-details-form.tsx:38`, `new-job-dialog.tsx:53`, `components/dashboard/members/add-member-dialog.tsx:55`, `components/dashboard/add-company-wizard.tsx:74`, `components/onboarding/onboarding-choice.tsx:87`
- Claim: If the browser is offline for a moment, or the web server cannot reach the API, the action rejects instead of returning a failure. In the first group the error goes to the nearest error boundary, and there is none, so saving a form or removing a Member replaces the page. In the second group the spinner stops and no message appears.
- Evidence: **Traced, not reproduced in a browser.** Next's docs: unhandled errors inside `startTransition` "will bubble up to the nearest error boundary" (`apps/web/node_modules/next/dist/docs/app/getting-started/error-handling.md:376`), and `apps/web/app` has no `error.tsx` (A-21). React Hook Form catches the error, clears `isSubmitting` and throws it again (`apps/web/node_modules/react-hook-form/dist/index.esm.mjs`, `handleSubmit`), so it ends as an unhandled rejection. Other buttons already handle this and say why: `components/dashboard/jobs/job-status-actions.tsx:33-40`. A-21 covers failed reads; an `error.tsx` would still take the builder off the screen. The builder keeps a local backup of unsaved edits (`use-form-backup.ts:99`), so those are not lost.
- Change: use the `job-status-actions.tsx` pattern (`try`/`catch`, `unstable_rethrow`, "Check your connection and try again.") in these calls, best as one small helper. Catching only in `apiFetch` is smaller but misses the offline browser. Risk: a redirect must be thrown on, which `unstable_rethrow` does.

### All uncached public page reads share one rate limit, so one crawler can make them fail for everyone
- Where: `apps/web/lib/public-jobs.ts:56-58,92,129-131`, `apps/api/src/common/trusted-client-throttler.guard.ts:37-53`, `apps/api/src/app.module.ts:62`
- Claim: These three reads send no visitor address, because they run inside a shared cache, so the API counts them all against the web server's own address: 100 a minute per route. A crawler that tries more than 100 unknown addresses in a minute (`/admin`, `/backup`, `/test`, ...) gets the route blocked for a minute, and an applicant whose page is not cached at that moment gets an error page instead of the job.
- Evidence: **Traced; the block itself is measured.** Every well-formed unknown slug is its own cache entry and so its own API call (`app/(public)/[companySlug]/page.tsx`, `loadCompany`; only malformed slugs are stopped). With the installed limiter's storage class, limit 100 and 60 s, call 101 is blocked, and so is the next call from anyone with that address, for 60 s. A 429 is not a 404, so each function throws (`public-jobs.ts:96-98`), and there is no `error.tsx`. Pages already cached (one hour) are not affected. **Not checked:** how many addresses Vercel calls from; with several, the limit is spread over them.
- Change: send only `x-internal-secret` from `public-jobs.ts`, and let the guard skip the limit, or use a much higher one, when the secret matches but no visitor address came with it. Cost: a crawler then reaches the database at its own speed, with 1 to 4 small indexed statements a call (baseline: `/public/:companySlug/branding` 1, `/public/:companySlug/:jobSlug` 4), so a higher limit is safer than none.

### A slow mail server holds up sign-up for 30 seconds or more, after the account already exists
- Where: `apps/api/src/app.module.ts:52-59`, `apps/api/src/auth/credentials.service.ts:22-27`, `apps/api/src/auth/verification.service.ts:21-27`
- Claim: Sign-up creates the account, signs in, then waits for the verification email before it answers. `SmtpTransport` is built with only a URL, so a mail server that does not answer keeps the person on a spinner for 30 s, and one that connects but stalls for minutes; if they give up and try again they are told the email already has an account.
- Evidence: **Traced.** The `await` is at `credentials.service.ts:25`. The defaults are connect 30 s, greeting 30 s, each command 1 minute and message data 5 minutes (`apps/api/node_modules/@nestjs/mail/dist/interfaces/smtp-transport-options.interface.d.ts:45-57`, applied in `dist/smtp/smtp.transport.js:57-63`). A failure that is reported is already handled well: it is logged and sign-up succeeds. Only slowness is not. "Send the link again" waits in the same way.
- Change: pass `timeouts: { connect: '5s', greeting: '5s', command: '10s', data: '20s' }` to `SmtpTransport`. Cost: a mail server slower than that loses the first email, and the dashboard reminder already offers to send it again. Do not stop awaiting the mail instead: that would create the problem in the first candidate.

### Every full dashboard load asks for the user and the companies in two requests
- Where: `apps/web/app/(dashboard)/layout.tsx:63,67,72`, `apps/web/lib/dal.ts:61-76,96-112`, `apps/web/app/(onboarding)/onboarding/page.tsx:29`, `apps/api/src/users/users.controller.ts`, `apps/api/src/companies/companies.controller.ts:16-20`
- Claim: The sidebar always needs both, and the API already has the user in hand when it answers `GET /companies`. One combined read saves one request on each full dashboard load, on onboarding, and on every save that renders the layout again.
- Evidence: **Traced, with statements from the baseline.** `/users/me` runs 1 statement (the session with its user). `/companies` runs that same statement plus the memberships. Earlier passes counted both requests in page loads and in saves (`.scratch/limits-audit/03-jobs-candidates-pipeline.md:11-19`). They run side by side, so this saves a billed request, not visible time. On a move between dashboard pages only `/companies` is asked, so nothing is saved there.
- Change: a signed-in read that answers `{ user, companies }`, one private-cached DAL function for it, and `getCurrentUser()` and `getMyCompanies()` picking from that. Keep `/users/me` for the landing page and `/verify-email`, which need no companies. Cost: small to medium; pages that need only the user (members, account settings) would also read the memberships when the layout is not rendered with them.

## Checked and left alone

- **No `enableShutdownHooks()`** (`main.ts`): `PrismaService.onModuleDestroy`, the queue workers' close and the reset service's wait for mails in progress never run on SIGTERM. I found no case where that changes the outcome: nothing in the app exits on SIGTERM, work goes on for the 10 s Cloud Run allows either way, and a long Re-check would be cut off with the hooks too.
- **Database connection failures:** the Prisma pool has a 20 s connect timeout, swallows errors on idle connections and checks a connection idle for over 1 s before using it (`@prisma/orm-postgres/dist/postgres-runtime-*.mjs`, `@prisma/orm-target-postgres/dist/driver__runtime.mjs`), so a frozen instance does not send a query on a dead one. BullMQ's pool also survives idle errors (`bullmq/dist/esm/postgres/postgres-connection.js`).
- **No timeout in `apiFetch`:** with the database unreachable the API itself gives up after about 20 s and answers 500. I found no read that hangs without end.
- **Schema:** on the audit database every foreign key has an index (Prisma adds them; checked in `pg_constraint` and `pg_index`). No code deletes Jobs, stages, form versions, Applications or users.
- **Node's compile cache in the image:** 8 runs each way showed no clear gain in import time (about 2.1 s without, 1.9 s with, within the noise; CPU time the same).
- **Limiter memory:** idle records are swept every 60 s, and limits are per route, so an office on one address is unlikely to reach 100.
- **The three queue handles and the migration check at boot:** noted in the limits audit as low and unmeasured; still unmeasured.

Note on scope: one read-only query of index names also went to the dev database `hiring` by mistake (it returned no rows). Everything else used `farraza_scale`, and nothing was written to either.

## Files

| File | Read | Result |
|---|---|---|
| Dockerfile | in full | nothing |
| apps/api/src/app.module.ts | in full | A slow mail server holds up sign-up; All uncached public page reads share one rate limit |
| apps/api/src/common/body-limits.ts | in full | nothing |
| apps/api/src/common/db-errors.ts | in full | nothing |
| apps/api/src/common/slugify.ts | in full | nothing |
| apps/api/src/common/sql-params.ts | in full | nothing |
| apps/api/src/common/trusted-client-throttler.guard.ts | in full | All uncached public page reads share one rate limit |
| apps/api/src/common/validation-errors.ts | in full | nothing |
| apps/api/src/config/env.schema.ts | in full | nothing |
| apps/api/src/health/health.controller.ts | in full | The documented startup probe looks once every 10 seconds |
| apps/api/src/health/health.module.ts | in full | nothing |
| apps/api/src/main.ts | in full | The documented startup probe looks once every 10 seconds |
| apps/api/src/prisma/contract.prisma | in full | nothing |
| apps/api/src/prisma/db.ts | in full | nothing |
| apps/api/src/prisma/prisma.module.ts | in full | nothing |
| apps/api/src/prisma/prisma.service.ts | in full | nothing |
| apps/web/app/(marketing)/layout.tsx | in full | nothing |
| apps/web/app/layout.tsx | in full | nothing |
| apps/web/lib/action-failure.ts | in full | nothing |
| apps/web/lib/api.ts | in full | When a call fails outright, several forms say nothing and others replace the whole page |
| apps/web/lib/dal.ts | in full | Every full dashboard load asks for the user and the companies in two requests |
| apps/web/next.config.ts | in full | nothing |
| packages/shared/src/messages.ts | in full | nothing |
