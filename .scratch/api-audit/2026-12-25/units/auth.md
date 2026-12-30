# auth

`lib:` is `apps/api/node_modules/@nestjs/authentication/dist/`, `mail:` is `apps/api/node_modules/@nestjs/mail/dist/`. Statement counts are traced from the code, except `/users/me`, which is in `baseline.json`.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password` pages | 0 | 0 | - | Forms only; no session read |
| `signUp` action (`apps/web/app/actions/auth.ts:21`) | 1 | 7: email lookup, user insert, session insert, expired-session delete, token insert, expired-token delete, cap check (+1 if a session is replaced) | 1 password hash, then 1 email, both before the reply | `credentials.service.ts:22-27`; candidate 2 |
| `signIn` action (`auth.ts:43`) | 1 | 3: credentials, session insert, expired-session delete (+1 if a session is replaced) | 1 hash | `auth.controller.ts:33-40`, `prisma-session.store.ts:46-60` |
| `signOut` action (`auth.ts:62`) | 1 | 2: session read, session delete (+1 touch) | - | `auth.controller.ts:42-48` |
| `/verify-email` page, signed in, good link | 3: `/users/me`, `verify`, `/users/me` again | 1 + 3 + 1 | - | `verify-email/page.tsx:30`, `email-verification.ts:24,35`; candidate 3 |
| `resendVerification` action | 1 | 4: session, token insert, expired delete, cap check (+1 touch) | 1 email before the reply | `email-verification.controller.ts:30-36`; candidate 2 |
| `forgotPassword` action | 1 | 0 before the reply, 4 after it | 1 email after the reply | `password-reset.controller.ts:23-28`; candidate 1 |
| `resetPassword` action | 1 | 12: token delete, credentials, sessions delete + list, password update, other tokens delete, sessions delete + list, mark verified, session insert, expired delete, user read | 1 hash | `password-recovery.service.ts:41-48`, `lib:account/password-reset.service.js:141-171,351-363,430-447` |
| `GET /auth/oidc/google/login` (web handler) | 1 | 3: state insert, expired delete, cap check | Google discovery, when not in memory (kept 1 h, lost on scale to zero) | `oidc.controller.ts:30-37`, `prisma-oidc-state.store.ts:35-68` |
| `GET /auth/oidc/google/callback` (web handler) | 1 | Returning user 4: state delete, identity with user, session insert, expired delete. First visit adds the email lookup and 1 or 2 inserts | Google token, keys (when not in memory), userinfo; 10 s timeout each | `oidc.controller.ts:51-57`, `account-linker.ts:23-81`, `lib:oidc/oidc.client.js:30-37` |
| Every signed-in request | - | 1: session and user together, 4 buffers (+1 `UPDATE` at most once a minute) | - | `prisma-session.store.ts:36-44`, `lib:session/session.service.js:87-109` |
| `GET /users/me` | 1 | 1 | - | `users.controller.ts:11-15`; nothing beyond the session read |

## Candidates

### 1. The password reset email is sent after the reply, when Cloud Run may give no CPU
- Where: `apps/api/src/auth/password-reset.controller.ts:23-28`, `apps/api/src/auth/password-recovery.service.ts:25-27`, `lib:account/password-reset.service.js:102-124` (the work starts in `setImmediate`) and `:240-269`, `apps/web/components/auth/forgot-password-form.tsx:43-60`, `apps/api/src/main.ts:9-37` (no `enableShutdownHooks()`).
- Claim: `POST auth/password/forgot` answers 202 before it looks the account up, stores the token or opens the mail connection, so on an otherwise idle API the email can stall until another request arrives, or be lost if the instance stops first. The person has been told "we've sent it a link", nothing retries, and a failure is only logged.
- Evidence: Traced in the code; Unproven on Cloud Run.
  - Order of events, run with the installed `PasswordResetService` and stub stores (300 ms stub mail): 0.4 ms `request()` returned, 0.7 ms account lookup starts, 14.8 ms mail send starts, 327 ms mail done. All of the work is after the reply.
  - Google: "With request-based billing, CPU is only allocated during request processing", and an idle instance "can be shut down at any time" (https://docs.cloud.google.com/run/docs/configuring/billing-settings). `docs/project-status.md:61` and the learning `2026-10-29-cloud-run-image-pnpm-deploy-drops-yahia.md` say the service was set up with request-based billing.
  - The package waits for unfinished sends in `onModuleDestroy` (`:237-239`), but a SIGTERM does not run that hook here, because shutdown hooks are not enabled.
  - Same cause as A-01, on a path A-01 does not list, and with no page polling to keep the instance awake.
  - What would settle it: on the deployed API, with nobody else using it, ask for a reset, leave the site alone, and compare the mail provider's receive time with the request's time in the Cloud Run log.
- Change: two options.
  - Keep the request open for the same fixed time for every address (for example 3 s) in `PasswordRecoveryService.forgot`. The CPU stays on and the answer still reveals nothing about the account. It costs 3 s of waiting and billed request time per reset, and a mail server slower than that can still stall.
  - Instance-based billing. It also settles A-01, costs more, and is what A-07's "Reopen when" waits for.
  - Awaiting the send itself is not an option: the reply time would show which addresses have accounts.

### 2. A mail server that hangs makes sign-up hang, after the account already exists
- Where: `apps/api/src/auth/credentials.service.ts:22-27`, `apps/api/src/auth/verification.service.ts:21-27`, `apps/api/src/auth/email-verification.mailer.ts:40-42`, `apps/api/src/app.module.ts:86-96` (`SmtpTransport` with only `url`), `mail:smtp/smtp.transport.js:58-63` (30 s connect, 30 s greeting, 1 min a command, 5 min data), `mail:utils/retry.util.js:2-3` (3 attempts), `apps/web/app/actions/auth.ts:28-40`.
- Claim: sign-up creates the user and the session, then waits for the email with no limit of its own, so while the mail server is unresponsive every new user watches a spinner for a minute and a half or more. The session cookie is only passed on at the end, so someone who reloads and tries again gets "An account with this email already exists", the outcome the comment on `sendAfterSignUp` says it avoids.
- Evidence: Measured on the mail part, Traced for the rest.
  - The installed `Mailer` and `SmtpTransport` with this app's options, against a local server that accepts the connection and never answers: the send failed after 91.1 s, on 3 connections (`Mail greeting timed out after 30000ms`).
  - The same send with `signal: AbortSignal.timeout(5000)` ended after 5.0 s, on 1 connection.
  - `sendAfterSignUp` catches the error, so with a limit the sign-up would finish normally and the dashboard reminder offers a new link.
  - "Send a new link" (`verification.service.ts:43-48`) waits the same way.
- Change: pass `signal: AbortSignal.timeout(10_000)` in `EmailVerificationMailer.send` (`signal` is in `mail:interfaces/mail-send.interface.d.ts`). One line. A mail server that works but needs more than 10 s would lose that first email; the user still has the reminder.

### 3. Confirming an email address asks the API who is signed in, twice, only to choose a fallback
- Where: `apps/web/app/(auth)/verify-email/page.tsx:30-33`, `apps/web/app/actions/email-verification.ts:35`, `apps/web/components/auth/verify-email-status.tsx:74-84`, `apps/web/lib/dal.ts` (`fetchCurrentUser`), `apps/web/lib/api.ts:22-24`.
- Claim: a signed-in person who opens a good link costs 3 API requests, and 2 of them are `GET /users/me`. The answer is used only when the link fails, to show either "Send a new link" or "Sign in".
- Evidence: Traced, not measured in a browser.
  - The page calls `getCurrentUserOrNull()` (request 1) and the browser then runs `verifyEmail` (request 2).
  - The action calls `revalidatePath('/', 'layout')`, which in a Server Function "updates the UI immediately (if viewing the affected path)" (`apps/web/node_modules/next/dist/docs/app/api-reference/functions/revalidatePath.md:19`). The page renders again and asks again (request 3), because `use cache: private` keeps nothing on the server between requests (`directives/use-cache-private.md:14`).
- Change: use `hasSessionCookie()` in place of `getCurrentUserOrNull()`, which leaves 1 request. With a stale cookie the person sees the button instead of the sign-in link, and pressing it already answers "Sign in to get a new link" (`resend-verification-button.tsx:56-64`). It bends the rule in `web.md` that only the DAL reads who is signed in, so export the check from `lib/dal.ts`. It happens about once per account, so the gain is small.

## Checked and left alone

- **Two sign-ups with one email at the same moment:** the loser's unique violation is not caught (`credentials.service.ts:29-38`, `users.repository.ts:16-23`), so it is a 500 with the generic message instead of the 409. One account exists and nothing is lost.
- **Rehash on sign-in** (`credentials.service.ts:46-48`) writes without checking that the hash is still the one it read, so it could undo a password reset that lands in between. It cannot happen today: every hash uses the current cost (`ln=17`), so the branch never runs. Make the update conditional before changing the hasher's cost.
- **A sign-in with the old password in the same fraction of a second as a reset** can keep its session: the old hash is read before the change and the session is created after the reset's last sign-out. It needs the old password and a window of about one hash.
- **A reset that fails after the new password is stored** answers an error, and a retry says the link is invalid, though the new password already works (`lib:account/password-reset.service.js:351-363`). Before that point the link is given back.
- **Sign-in, sign-up, forgot and reset forms** have no `catch` around the action, so a dropped connection stops the spinner with no message; the verify and resend components do catch it. Trying again works.
- **Google's userinfo call** on each callback repeats what the ID token normally holds. The package has no option to skip it.
- **Sign-in lands on `/dashboard`**, which reads the companies only to redirect to the first one, and the next page reads them again. Those pages belong to the `companies` unit.
- **Email token and OIDC state cap check** uses the `expires_at` index or a scan of pending rows only; expired rows go on each write (A-14, A-17).

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/auth/account-linker.ts` | full | nothing |
| `apps/api/src/auth/auth.controller.ts` | full | nothing |
| `apps/api/src/auth/auth.module.ts` | full | nothing |
| `apps/api/src/auth/credentials.service.ts` | full | candidate 2 |
| `apps/api/src/auth/dto/auth.dto.ts` | full | nothing |
| `apps/api/src/auth/dto/oidc-login.dto.ts` | full | nothing |
| `apps/api/src/auth/dto/password-reset.dto.ts` | full | nothing |
| `apps/api/src/auth/dto/verify-email.dto.ts` | full | nothing |
| `apps/api/src/auth/email-verification.controller.ts` | full | candidate 2 (resend waits the same way) |
| `apps/api/src/auth/email-verification.mailer.ts` | full | candidate 2 |
| `apps/api/src/auth/oidc.controller.ts` | full | nothing |
| `apps/api/src/auth/oidc.options.ts` | full | nothing |
| `apps/api/src/auth/password-recovery.service.ts` | full | candidate 1 |
| `apps/api/src/auth/password-reset.controller.ts` | full | candidate 1 |
| `apps/api/src/auth/password-reset.mailer.ts` | full | candidate 1 (the send it makes runs after the reply) |
| `apps/api/src/auth/prisma-email-token.store.ts` | full | nothing |
| `apps/api/src/auth/prisma-mfa.store.ts` | full | nothing (not configured, never called) |
| `apps/api/src/auth/prisma-oidc-state.store.ts` | full | nothing |
| `apps/api/src/auth/prisma-refresh-token.store.ts` | full | nothing (not configured, never called) |
| `apps/api/src/auth/prisma-session.store.ts` | full | nothing |
| `apps/api/src/auth/session-auth.provider.ts` | full | nothing |
| `apps/api/src/auth/verification.service.ts` | full | candidate 2 |
| `apps/api/src/users/user.ts` | full | nothing |
| `apps/api/src/users/users.controller.ts` | full | nothing |
| `apps/api/src/users/users.module.ts` | full | nothing |
| `apps/api/src/users/users.repository.ts` | full | nothing |
| `apps/api/src/users/users.service.ts` | full | nothing (empty class) |
| `apps/web/app/(auth)/forgot-password/page.tsx` | full | nothing |
| `apps/web/app/(auth)/layout.tsx` | full | nothing |
| `apps/web/app/(auth)/reset-password/page.tsx` | full | nothing |
| `apps/web/app/(auth)/sign-in/page.tsx` | full | nothing |
| `apps/web/app/(auth)/sign-up/page.tsx` | full | nothing |
| `apps/web/app/(auth)/verify-email/page.tsx` | full | candidate 3 |
| `apps/web/app/actions/auth.ts` | full | candidate 2 |
| `apps/web/app/actions/email-verification.ts` | full | candidate 3 |
| `apps/web/app/actions/password-reset.ts` | full | nothing |
| `apps/web/app/auth/oidc/[provider]/callback/route.ts` | full | nothing |
| `apps/web/app/auth/oidc/[provider]/login/route.ts` | full | nothing |
| `apps/web/components/auth/forgot-password-form.tsx` | full | candidate 1 (its message says the link was sent) |
| `apps/web/components/auth/resend-verification-button.tsx` | full | nothing |
| `apps/web/components/auth/reset-password-form.tsx` | full | nothing |
| `apps/web/components/auth/sign-in-form.tsx` | full | nothing |
| `apps/web/components/auth/sign-up-form.tsx` | full | nothing |
| `apps/web/components/auth/verify-email-status.tsx` | full | candidate 3 |
| `apps/web/lib/oidc.ts` | full | nothing |
| `packages/shared/src/auth.ts` | full | nothing |
| `packages/shared/src/oidc.ts` | full | nothing |
