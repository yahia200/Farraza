# Auth, companies and app shell

Code paths are from the repo root. Request counts marked "code" come from reading the code, not from a running app.
`auth-lib/` = `apps/api/node_modules/@nestjs/authentication/dist/`, `next-docs/` = `apps/web/node_modules/next/dist/docs/app/`.

## Over-estimated defaults

Nothing here is badly over-sized. The two rows below are optional.

| # | What (file:line) | Current | Suggested | Why | Effect on existing data/users | Confidence |
|---|---|---|---|---|---|---|
| 1 | Google login start has no limit of its own (`apps/api/src/auth/oidc.controller.ts:30`, global limit `apps/api/src/app.module.ts:67`) | 100 per minute per visitor | `@Throttle` of 20 per 10 minutes, as on the other auth routes | A GET that writes an `oidc_states` row and runs 2 more statements each time (`prisma-oidc-state.store.ts:40-86`) | No stored data. An office behind one address would share the 20 | Medium |
| 2 | Uploaded logo cap (`packages/shared/src/company-logo.ts:17`) | 900 KB after the browser shrinks it to 512 px | 500 KB, or leave | It is shown small and loads on public pages. A shrunk 512 px image should be far smaller (inferred, unmeasured). An animated image skips the shrink (`apps/web/lib/prepare-logo.ts`, `shrink`) | Checked only on upload, so stored logos keep working. The message at `company-logo.ts:22` says "900 KB" and would change too | Low |

## Optimisations

### 1. Signed-out visitors cost an API request (the landing page too)
- **Where:** `apps/web/components/NavBar.tsx:11` calls `getCurrentUserOrNull()`; `apps/web/lib/dal.ts:62-69` calls `GET /api/users/me` even with no session cookie.
- **Now (code):** every landing page view, anonymous and crawlers included, sends 1 request to Cloud Run and can cold-start it. The API answers 401 without a database query (`auth-lib/session/session.service.js`, `validate` returns early with no token). The Login button shows a skeleton until then. `/verify-email` does the same, and a signed-out hit on a dashboard URL asks for both `/users/me` and `/companies`.
- **Change:** in `fetchCurrentUser`, return `null` at once when `(await cookies()).has(SESSION_COOKIE)` is false; do the same redirect to `/sign-in` in `getMyCompanies`. Docs: `next-docs/api-reference/functions/cookies.md` (`has`).
- **Saving:** 1 request (and possibly a cold start) per anonymous landing view. Probably the biggest saving in this part if the landing page gets traffic (traffic unmeasured).
- **Effort:** S. **Trade-off:** none for signed-in users; a stale cookie still goes to the API as today.

### 2. Opening a candidate calls `/api/users/me` only to get your own id
- **Where:** `apps/web/components/dashboard/candidates/candidate-detail.tsx:44-47`, used at `:213` (`currentUserId`).
- **Now (code):** the layout's `getCurrentUser()` result is not reused on a client-side navigation (`use cache: private` is not kept on the server across requests, `next-docs/api-reference/directives/use-cache-private.md`), so each opened candidate asks again. The row-reads report measured 5 requests per candidate open.
- **Change:** have the application detail response carry the viewer's id (or mark their own rating) and drop the `getCurrentUser()` call there.
- **Saving:** 1 of those 5 requests, and its auth query, on the most repeated HR action (inferred; confirm in the network log).
- **Effort:** S (API response, DAL type, one component). **Trade-off:** a slightly wider detail response.

### 3. Session activity is written up to once a minute
- **Where:** `apps/api/src/app.module.ts:37` leaves `touchInterval` at its default of 1 minute (`auth-lib/interfaces/session.interface.d.ts`).
- **Now:** an active user causes at most 1 extra `UPDATE sessions` per minute.
- **Change:** `touchInterval: '15m'`. Against a 3 day idle timeout the user sees no difference.
- **Saving:** small. The database is already awake for the request, so this is tidiness more than compute.
- **Effort:** S (one line). **Trade-off:** `lastActiveAt` is up to 15 minutes old, so idle expiry can come up to 15 minutes early.

## Checked and fine

- **Session lifetimes** 14 days absolute, 3 days idle (`app.module.ts:37`; library defaults 7 days and 1 day). Reasonable for HR users. 3 days is just enough for a weekend: Friday evening to Monday evening. A longer weekend means signing in again.
- **Link lifetimes** (library defaults): verification 24 h, reset 1 h, Google transaction 10 min (`auth-lib/account/*.service.js`, `auth-lib/oidc/oidc.service.js`).
- **Expired rows** are deleted when the next one is written: sessions on sign-in (`prisma-session.store.ts:63-66`), email tokens and OIDC states on save. No scheduled job is needed.
- **`maxPending = 100_000`** for email tokens and OIDC states (`prisma-email-token.store.ts:28`, `prisma-oidc-state.store.ts:22`). Far above real use, but it is only a flood backstop, and lowering it lets a flood push out real users' links sooner. Leave.
- **Refresh token and MFA stores** are not used by any route (inferred that they add no queries, since neither feature is configured).
- **Route limits**: sign-in 10, sign-up 5, forgot 5, resend 5, each per 10 minutes. The global 100 per minute is counted per route and per visitor (`generateKey` in `apps/api/node_modules/@nestjs/throttler/dist/throttler.guard.js`), so a small office sharing one address is unlikely to hit it. Counts are in memory, so they reset on scale to zero and are per instance.
- **Length limits**: password 12 to 128, name 100, company name 100, logo link 2048.
- **Queries per authenticated request**: session with user, then membership (`prisma-session.store.ts:41-48`, `companies.repository.ts:64-86`). Already done in the row-reads work.
- **Requests per navigation**: `getMyCompanies()` is shared within one render (`dal.ts:94-121`). Sidebar and list links use the default prefetch, which with `partialPrefetching` loads only the App Shell (`next-docs/api-reference/components/link.md`, "prefetch"). The row-reads report measured 3 requests for the overview page. No `prefetch={true}` is left in the app.
- **Uploaded logos** are cached for a year under a versioned URL (`storage.service.ts:143`, `company-logo.ts`).
- **Members list** has no paging: right for 1 to 5 members.

## Questions for the owner

None change a recommendation.
