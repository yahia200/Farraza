# auth

Read at 9b6fb48. `auth-lib/` = `apps/api/node_modules/@nestjs/authentication/dist/`, `mail-lib/` = `apps/api/node_modules/@nestjs/mail/dist/`.
Statement counts are traced from the code, except `GET /users/me`, which is in `baseline.json`. The app was not run.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Open /sign-in, /sign-up, /forgot-password, /reset-password | 0 | 0 | none | Static shells; only `searchParams` is read (`sign-in/page.tsx:24`, `reset-password/page.tsx:23`) |
| Every signed-in request | - | 1, plus at most one `UPDATE sessions` a minute | none | Session and user in one statement (`prisma-session.store.ts:36`); a failed touch does not fail the request (`auth-lib/session/session.service.js`, `touch`) |
| `GET /users/me` | 1 | 1 (4 buffers, measured) | none | Returns the user already read by authentication (`users.controller.ts:11`) |
| Sign up | 1 | 7: find email, insert user, insert session, delete expired sessions, insert token, delete expired tokens, read the cap | 1 password hash, 1 email, **awaited** | `auth.ts:28` → `credentials.service.ts:22-27` → `prisma-email-token.store.ts:37-48` → `email-verification.mailer.ts:41`. One more delete if the browser had a session. Then /onboarding reads `/users/me` and `/companies` |
| Sign in | 1 | 3: credentials, insert session, delete expired sessions | 1 password hash | `auth.ts:49` → `auth.controller.ts:33-39`. One more delete if the browser had a session. Then /dashboard |
| Sign out | 1 | 2: read session, delete it | none | `auth.ts:62-68` → `auth.controller.ts:44` |
| Open /verify-email | 1 (`/users/me`), 0 with no cookie | 1 | none | `verify-email/page.tsx:30` |
| Verify action, on load | 1 | 3: consume token, mark verified, delete the user's other tokens | none | `verify-email-status.tsx:34` → `email-verification.ts:24` → `verification.service.ts:34`. `revalidatePath` then renders the page again (1 more `/users/me` when signed in) |
| "Send a new link" | 1 | 4: session, insert token, delete expired, read the cap | 1 email, **awaited** | `email-verification.ts:47` → `email-verification.controller.ts:34` |
| Forgot password | 1 | 4, **after the response**: find account, insert token, delete expired, read the cap | 1 email, **after the response** | `password-reset.ts:35` → `password-reset.controller.ts:26` → `password-recovery.service.ts:25` → `auth-lib/account/password-reset.service.js:119-123` |
| Reset password | 1 | 12: consume token, find account, delete and list sessions, store hash, delete tokens, delete and list sessions, mark verified, insert session, delete expired sessions, find user | 1 password hash | `password-reset.ts:65` → `password-recovery.service.ts:41`. Rare, and the order is the library's |
| Start Google sign-in | 1 | 3: insert state, delete expired, read the cap | Google discovery, cached 1 h in memory, 10 s timeout | `login/route.ts:29` → `oidc.controller.ts:36` → `prisma-oidc-state.store.ts:35-47` |
| Google callback | 1 | 4 for a returning user: consume state, find identity, insert session, delete expired. A first visit adds the email lookup and the inserts | Token exchange (10 s timeout), Google's keys (5 s timeout) | `callback/route.ts:15` → `oidc.controller.ts:56` → `account-linker.ts:23-81` |

## Candidates

### A password reset email may never be sent, because all of its work runs after the response
- Where: `apps/api/src/auth/password-recovery.service.ts:25-27`, `apps/api/src/auth/password-reset.controller.ts:23-28`, `auth-lib/account/password-reset.service.js:102-124` and `:240-269`, `apps/api/src/main.ts:9-36` (no `enableShutdownHooks()`), `apps/web/app/actions/password-reset.ts:35-44`, `apps/web/components/auth/forgot-password-form.tsx:51-60`
- Claim: `POST /auth/password/forgot` answers 202 first and only then finds the account, stores the token and talks to the mail server, but Cloud Run gives the API no CPU once the last open request has returned. When nobody else is using the API, someone locked out of their account is told "we've sent it a link", and the email can come late (when another request wakes the instance) or never (when the instance is stopped first), with nothing to retry it.
- Evidence: Unproven on the deployed app; the steps that cause it are traced.
  1. `request()` queues the work with `setImmediate` and returns `void` (`password-reset.service.js:119-123`). The controller returns 202 at once.
  2. The four statements and the SMTP conversation all run after that (`:240-269`).
  3. The forgot-password page makes no further API request that would lend CPU: the action returns and the form shows its message.
  4. The service scales to zero and does not keep CPU always allocated (project note of 2026-12-24; `docs/project-status.md:61`, `docs/feature-backlog.md:89`). Google's page says CPU is only allocated during request processing under request-based billing, and points to instance-based billing for work after a response: https://docs.cloud.google.com/run/docs/configuring/billing-settings
  5. The work is only a promise in memory. The library waits for it on shutdown (`onModuleDestroy`, `:237-239`), but Nest runs that on SIGTERM only after `enableShutdownHooks()`, and no file in `apps/api/src` calls it. A stop or a deploy drops the email without a log line.
  - Test that settles it: leave the deployed API without traffic until it has scaled to zero, submit /forgot-password once for a real account, send nothing else, and compare the email's arrival with the request's time in the Cloud Run log. Repeat about five times.
  - Same root cause as A-01, but another feature: here the user has no other way in and no progress to look at.
- Change: hold the request open for a fixed time, the same for every address: in `forgot()`, call `this.passwordReset.request(email)` and then await a delay of about 3 s. The work gets CPU while the request is open, and the timing still tells nothing about the account. Costs: a 3 s spinner, 3 s of billed request, and a send slower than 3 s is still exposed. The alternative is instance-based billing, which needs no code and also covers A-01, but bills for the whole life of the instance. `enableShutdownHooks()` is a possible addition, not a fix alone: it also runs every other module's shutdown, so the order against `PrismaService.onModuleDestroy` needs checking.

### A mail server that hangs holds sign-up for about 92 seconds, and trying again says the account already exists
- Where: `apps/api/src/auth/credentials.service.ts:22-27`, `apps/api/src/auth/verification.service.ts:21-27` and `:43-48`, `apps/api/src/auth/email-verification.mailer.ts:40-42`, `apps/api/src/app.module.ts:50-60` (no `timeouts`, no `retry`), `apps/web/app/actions/auth.ts:28-40`
- Claim: sign-up creates the account and the session, then waits for the verification email, and the library's defaults allow 30 s for the server's greeting and three attempts. If the mail server accepts the connection and stays silent, the new user watches a spinner for a minute and a half; if they reload and submit again they get "An account with this email already exists", because the session cookie only reaches the browser once the API has answered.
- Evidence: Measured for the send, traced for the rest.
  - A throwaway script used the installed `MailModule`, `SmtpTransport` and `Mailer` against a local server that accepts connections and never answers. With this app's options (only `url`): **92,279 ms, 3 attempts**, then `MailTimeoutError: Mail greeting timed out after 30000ms`. With `signal: AbortSignal.timeout(5000)` on the send: **4,999 ms, 1 attempt**.
  - Defaults: `mail-lib/smtp/smtp.transport.js:57-62` (connect 30 s, greeting 30 s, command 1 min, data 5 min), `mail-lib/utils/retry.util.js:2` (3 attempts). A server that stalls later in the conversation can hold it longer.
  - `credentials.service.ts:23-24` commit the user and the session before `:25` awaits the send. `sendAfterSignUp` catches a mail failure so that a retry does not hit "this email already has an account" (its own comment), but it only helps once the send has given up.
  - "Send a new link" waits the same time, then shows its error.
- Change: pass `signal: AbortSignal.timeout(10_000)` in `EmailVerificationMailer.send` (`signal` is in `MailDeliveryOptions`, `mail-lib/interfaces/mail-send.interface.d.ts:8`, which `MailableSendOptions` includes). One line, and it covers sign-up and resend. Risk: a server that works but needs more than 10 s loses that email. The failure is already logged, and the dashboard reminder offers a new link.

## Checked and left alone

- **Cap check on `email_tokens` and `oidc_states`**: every save walks the index over all pending rows on the platform (`prisma-email-token.store.ts:67-71`, `prisma-oidc-state.store.ts:60-64`). Measured in a rolled-back transaction with 20,002 pending tokens: 303 buffers, 3.3 ms. Expired rows go on each save, so it only counts the last 24 h (10 min for Google), and it stops at 100,000. See A-14 and A-17.
- **Deleting expired sessions and tokens on write** uses the `expires_at` index: 2 buffers with 20,002 rows in the table.
- **Two sign-ups with one new email at the same moment**: the unique constraint keeps one account, but the loser gets the generic error instead of the 409, because `register` does not map the violation (`credentials.service.ts:29-38`). No data is harmed, and the submit button is disabled while sending.
- **A link consumed when a later step fails**: the library saves the token back if marking the address or storing the password throws, so the link still works.
- **Reset fails after the new password is stored**: the user sees an error and the link is spent, but the new password works.
- **No connection between the browser and the web app**: the sign-in, sign-up, forgot and reset forms do not catch a rejected Server Action, so the spinner stops with no message. "Send a new link" and the verify page do catch it. Nothing is lost.
- **Sign-out while the API cannot be reached**: `apiFetch` rejects before the cookie is cleared (`auth.ts:64-65`), so the user stays signed in and can try again.
- **/dashboard after sign-in** reads `/companies` only to pick the first company, and the company page reads it again. It belongs to the dashboard's unit, and how much of the layout is rendered twice was not checked in a running app.
- **Verifying an address renders the page again** (1 extra `/users/me`). Once per account, and the same `revalidatePath` clears the dashboard reminder.
- **Connecting Google to a password account**: the API supports it (`?link=true`), but no page in the web app links to it, although the refusal message says to "connect Google from your account" (`packages/shared/src/oidc.ts`). Verifying the email address first also makes Google sign-in work. A missing feature, not a speed or reliability finding.
- **Refresh token and MFA stores**: with `accessToken` and `mfa` not configured, the library returns before it reads them (`isEnrolled`, `revokeAll`), so they add no statements.

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/auth/account-linker.ts` | full | nothing |
| `apps/api/src/auth/auth.controller.ts` | full | nothing |
| `apps/api/src/auth/auth.module.ts` | full | nothing |
| `apps/api/src/auth/credentials.service.ts` | full | A mail server that hangs holds sign-up |
| `apps/api/src/auth/dto/auth.dto.ts` | full | nothing |
| `apps/api/src/auth/dto/oidc-login.dto.ts` | full | nothing |
| `apps/api/src/auth/dto/password-reset.dto.ts` | full | nothing |
| `apps/api/src/auth/dto/verify-email.dto.ts` | full | nothing |
| `apps/api/src/auth/email-verification.controller.ts` | full | nothing |
| `apps/api/src/auth/email-verification.mailer.ts` | full | A mail server that hangs holds sign-up |
| `apps/api/src/auth/oidc.controller.ts` | full | nothing |
| `apps/api/src/auth/oidc.options.ts` | full | nothing |
| `apps/api/src/auth/password-recovery.service.ts` | full | A password reset email may never be sent |
| `apps/api/src/auth/password-reset.controller.ts` | full | A password reset email may never be sent |
| `apps/api/src/auth/password-reset.mailer.ts` | full | nothing |
| `apps/api/src/auth/prisma-email-token.store.ts` | full | nothing (cap check: left alone) |
| `apps/api/src/auth/prisma-mfa.store.ts` | full | nothing |
| `apps/api/src/auth/prisma-oidc-state.store.ts` | full | nothing (cap check: left alone) |
| `apps/api/src/auth/prisma-refresh-token.store.ts` | full | nothing |
| `apps/api/src/auth/prisma-session.store.ts` | full | nothing |
| `apps/api/src/auth/session-auth.provider.ts` | full | nothing |
| `apps/api/src/auth/verification.service.ts` | full | A mail server that hangs holds sign-up |
| `apps/api/src/users/user.ts` | full | nothing |
| `apps/api/src/users/users.controller.ts` | full | nothing |
| `apps/api/src/users/users.module.ts` | full | nothing |
| `apps/api/src/users/users.repository.ts` | full | nothing |
| `apps/api/src/users/users.service.ts` | full | nothing |
| `apps/web/app/(auth)/forgot-password/page.tsx` | full | nothing |
| `apps/web/app/(auth)/layout.tsx` | full | nothing |
| `apps/web/app/(auth)/reset-password/page.tsx` | full | nothing |
| `apps/web/app/(auth)/sign-in/page.tsx` | full | nothing |
| `apps/web/app/(auth)/sign-up/page.tsx` | full | nothing |
| `apps/web/app/(auth)/verify-email/page.tsx` | full | nothing |
| `apps/web/app/actions/auth.ts` | full | A mail server that hangs holds sign-up |
| `apps/web/app/actions/email-verification.ts` | full | nothing |
| `apps/web/app/actions/password-reset.ts` | full | A password reset email may never be sent |
| `apps/web/app/auth/oidc/[provider]/callback/route.ts` | full | nothing |
| `apps/web/app/auth/oidc/[provider]/login/route.ts` | full | nothing |
| `apps/web/components/auth/forgot-password-form.tsx` | full | A password reset email may never be sent |
| `apps/web/components/auth/resend-verification-button.tsx` | full | nothing |
| `apps/web/components/auth/reset-password-form.tsx` | full | nothing |
| `apps/web/components/auth/sign-in-form.tsx` | full | nothing |
| `apps/web/components/auth/sign-up-form.tsx` | full | nothing |
| `apps/web/components/auth/verify-email-status.tsx` | full | nothing |
| `apps/web/lib/oidc.ts` | full | nothing |
| `packages/shared/src/auth.ts` | full | nothing |
| `packages/shared/src/oidc.ts` | full | nothing |
