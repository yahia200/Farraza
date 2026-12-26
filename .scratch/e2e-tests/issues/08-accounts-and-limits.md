# 08: Accounts work, and limits count each visitor

**What to build:** Browser tests of the account pages, and API tests of the rate limiter. Story 13.

**Accounts, in the browser**

- Sign in, sign out, and a wrong password. After signing out, Back doesn't show the dashboard's data.
- A page opened while signed out leads to sign-in.
- A session that ended elsewhere: the next click leads to sign-in, not to an error. Use a page link or one of the actions fixed in audit-fixes ticket 03, not one of the eight places in finding A-62, which can show "Check your connection" for a moment.
- Password reset: the link works once, the new password works, the old one doesn't, and every other session of that User ends (`docs/nestjs/auth.md`, `reset()`).
- An expired reset link and an expired verification link are refused with a clear message. The ageing helper makes them old.
- Forgot password answers the same for a known and an unknown email.
- Email verification: the link works once; "Send the link again" sends a new one.
- Switching Company shows the right Company, and its role.
- After another User signs in on the same browser, nothing of the first User is left on screen.

**Limits, through the API**

- Each route's own limit: sign-up 5, sign-in 10, forgot password 5, resend 5, uploads 20, submit 5, each per 10 minutes.
- One visitor who is blocked doesn't block another.
- `x-client-ip` without the right secret is ignored, so nobody can invent an address to get around a limit.

**Blocked by:** 02, 03, 06 (the ageing helper)

**Status:** ready-for-agent

- [ ] Every point above
- [ ] The limit tests use their own visitors and don't slow or block other tests. The call without the secret counts against the test machine's own address, so check that no other test depends on it
- [ ] Emails are looked up by recipient, so parallel tests don't read each other's
- [ ] Seen failing for the right reason: the secret check removed from the limiter

## Comments
