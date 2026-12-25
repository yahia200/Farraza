# 15: Sign-up doesn't wait on a silent mail server

**What to build:** Sign-up finishes within about 10 seconds when the mail server is silent, down from about 90. The new User can carry on and ask for a new link from the dashboard reminder. Finding A-34. Spec story 34.

Mail gets about 3 seconds each to connect, be greeted and per command, 10 seconds for the message, and 10 seconds in total per send. The total also applies to password reset emails. A send that runs out is logged as today. This does not settle A-33 (when the reset email is sent), which waits for the owner.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] API service tests: the verification and the reset email are both sent with a time limit, and sign-up succeeds when the send fails
- [x] Local check: with mail pointed at a server that accepts connections and never answers, a sign-up finishes in about 10 seconds; the measured time is recorded below
- [x] The failed send is logged, and the dashboard reminder can send a new link once mail works
- [x] A normal send still works

## Comments

**2026-12-25, implementer.** Built: `SMTP_TIMEOUTS` and `mailSendLimit()` in `apps/api/src/mail/mail-time-limits.ts`. The first goes on the `SmtpTransport` in `app.module.ts`, the second is the `signal` of both sends (`email-verification.mailer.ts`, `password-reset.mailer.ts`). Boxes 1 and 4 are ticked from the tests and the measurements below. Boxes 2 and 3 wait for the verifier: there was no database, so no sign-up request was made.

**Tests.** A mailbox that never answers (`src/testing/silent-mailbox.ts`) hung both specs before the change. Now sign-up succeeds, the failure is logged, and a link sent after the mailbox recovers verifies the address. The tests shorten the 10 seconds and check that 10 seconds was asked for.

**Measured** with the built services, the real `SmtpTransport` and a local TCP server. The users, sessions and tokens were kept in memory, and there was no HTTP. "Reset" is the time until the email was delivered or the failure was logged; the reply to the visitor does not wait for it.

| Mail server | Sign-up | Reset | Connections |
|---|---|---|---|
| Behaves | 0.22 s, delivered | 0.03 s, delivered | 1 |
| Accepts and never answers | **10.21 s** | 9.38 s | 3 |
| Greets, then goes silent | **10.22 s** | 10.02 s | 3 |
| Answers every command after 2.5 s | 10.22 s | 10.01 s | 1 |
| Takes the message and never confirms it | 10.36 s | 10.01 s | 1 |

- The sign-up times include about 0.2 s of password hashing.
- Before the change the audit measured 91.1 to 92.7 s for the silent server. That was not measured again.
- Every failed send was logged, with `TimeoutError`, or with `MailTimeoutError` when the third attempt ended before the 10 seconds (the waits between attempts are random).
- After the server recovered, `VerificationService.resend` delivered at once.
- **The slow server is a real cost:** one that answers, but needs over 10 seconds in all, loses the email.
- **The message is not sent twice when the server is slow to confirm it:** the 10 second total ends the send before the message's own 10 seconds do, and a send that hits the total is not tried again.
- Not tried: a real mail provider, with TLS and a password. Its connection and TLS handshake must fit in 3 seconds.

**For the verifier.** Needs Postgres, and the web app on http://localhost:3000. Save this as `silent-smtp.mjs` and run it with `node silent-smtp.mjs`:

```js
import net from 'node:net';
net.createServer((s) => s.on('error', () => {})).listen(3198, () => console.log('silent on 3198'));
```

1. Start the API with `SMTP_URL=smtp://localhost:3198` set on the command. Sign up in the browser with a new address. Expected: onboarding opens after about 10 seconds, not 90. Record the time. Proves `signal: mailSendLimit()` in `EmailVerificationMailer.send` and the `catch` in `VerificationService.sendAfterSignUp`.
2. Read the API log. Expected: `Could not send the verification email to user <id>` with a timeout error. Proves the same `catch`.
3. Finish onboarding and, on the dashboard reminder, press "Send a new link". Expected after about 10 seconds: a failure message, and the button can be pressed again. Proves the `default` case in `resendVerification` (`apps/web/app/actions/email-verification.ts`).
4. Restart the API without the silent server: `SMTP_URL` pointing at a mail catcher, or unset where `.env` does not set it, so that emails are printed to the log. Press "Send a new link" again. Expected: "Sent. Check your inbox, and your spam folder.", and the link in the email verifies the address. Proves the reminder half of box 3.
5. With the silent server again, ask for a password reset for that address. Expected: the page answers at once, and about 10 seconds later the log says `A password reset request failed`. Proves the `signal` in `PasswordResetMailer.send`. When the email is sent relative to the reply is A-33 and has not changed.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

| Step | Result |
|---|---|
| Sign-up, silent mail server | onboarding opens after 10.1 seconds |
| API log | "Could not send the verification email to user ...", `MailTimeoutError` |
| "Send a new link", silent server | message after 10.3 seconds, and the button works again |
| "Send a new link", server back | sent, and its link verifies the address |
| Password reset, silent server | the page answers in 0.3 seconds; the failure is in the log 10 seconds later |
