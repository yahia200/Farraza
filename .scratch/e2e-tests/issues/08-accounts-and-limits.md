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

**Status:** resolved

- [ ] Every point above
- [x] The limit tests use their own visitors and don't slow or block other tests. The call without the secret counts against the test machine's own address, so check that no other test depends on it
- [x] Emails are looked up by recipient, so parallel tests don't read each other's
- [x] Seen failing for the right reason: the secret check removed from the limiter

## Comments

**2026-12-26.** Ten browser tests in `apps/e2e/tests/accounts.spec.ts` (`@auth`), eight API tests in `apps/e2e/tests/limits.spec.ts` (`@limits`), and `makeEmailLinkOlder(link, age)` in `apps/e2e/support/ageing.ts` with its unit tests. A link's expiry is stored when it is sent, in `email_tokens.expires_at`, and the package compares it with the clock (`apps/api/node_modules/@nestjs/authentication/dist/account/password-reset.service.js` and `email-verification.service.js`). `--repeat-each=10` gave 180 of 180 in 1.4 minutes; the whole suite gave 142 of 142 in 1.5 minutes.

**First box left open: the last point of the browser list has a fault in the app.** When another User signs in within about 0.3 s of the sign-in page appearing after a sign-out, the browser goes to the first User's Company address and shows "404" beside the second User's own sidebar. None of the first User's data is shown, only that address.

| Time between the sign-in page and the second sign-in | Wrong |
|---|---|
| 0 ms | 10 of 16 |
| 100 ms | 9 of 15 |
| 300, 700 and 1500 ms | 0 of 45 |
| 3, 15 and 40 s | 0 of 24 |
| 0 ms, with a reload of the sign-in page first | 0 of 8 |

It comes from the browser, not from the server. With the server's answer to `/dashboard` held back for half a second, the browser had already asked for the first User's Company 7 to 38 ms after asking for `/dashboard`, and the held answer named only the second User's Company. So Next.js's client router reuses where `/dashboard` led last time; the exact place in Next.js was not looked for. A person can hardly be that quick, so in the test the second User types the email at a person's pace. It is not an `openFinding`, because it depends on timing (spec, D13). The owner chose the ledger on 2026-12-26: it is A-65 there, not fixed.

**Also seen, not tested:** after switching Company, Next.js's announcement for screen readers (`next-route-announcer`) can hold the name of the previous Company. It takes the first `h1` while the new title isn't there yet (`apps/web/node_modules/next/dist/client/components/app-router-announcer.js`). It is not on screen, so the test looks at the dashboard only.

**The label** is "Send a new link", not "Send the link again".

**Broken to see each test fail** (since restored). Each failed on the assertion for that point, except where noted.

| Test | Broken |
|---|---|
| Sign in, sign out, Back | Any password accepted; sign-out keeps the session and the cookie; the web app keeps showing the last User's Companies without a cookie (Back stayed on the dashboard) |
| Opened while signed out | The web app's own check for a missing session |
| Session ended elsewhere | A 401 no longer leads to sign-in, for the page link and for "Save changes" separately |
| Reset link | A used link accepted again; the other sessions kept; the new password not stored, so the old one still worked |
| Expired reset link, expired verification link | The stored expiry ignored |
| "Forgot your password?" | An unknown email refused |
| Verification link works once | A used link stays in the database |
| "Send a new link" | Nothing sent |
| Switching Company | The sidebar always shows the first Company |
| Another User on the same browser | The web app remembers the first User of a visitor |
| Each limit | Every limit one higher; `sign-in` per minute instead of per 10 minutes |
| One visitor doesn't block another | All visitors counted as one. For sign-up and the new verification link this already stopped the preparation, and sign-in had failed earlier, on its shorter time, so the last assertion of those three was not seen failing |
| Invented address | The secret check removed from the limiter: the sixth call got 202, not 429 |
| Ageing helper (unit) | Written before the helper; `psql` is mocked there |

Removing one safeguard was often not enough, because a second one held: `revalidatePath` after sign-in and sign-out, the 401 check of the Members page alone, and deleting a User's sessions (the package then refuses the reset).

**Calls without the secret** use only `POST /auth/password/forgot`. No other test calls that route without a visitor address (searched), and the limiter counts per route. These two tests expect only their sixth call to be refused, so they also pass when the computer is blocked already.

**Not checked:** that a limit ends after 10 minutes (only the wait that the API names, `Retry-After`), the limit of 20 on the Google sign-in route, and that an unknown email takes as long to answer as a known one.
