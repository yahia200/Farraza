# 04: No API call for signed-out visitors

**What to build:** With no session cookie, the web app treats the visitor as signed out without asking the API, both for the current user and for their companies. Spec stories 29-31.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Loading the landing page signed out makes no API request and shows Login
- [x] A signed-in User still sees Dashboard
- [x] A dashboard address opened signed out still redirects to sign-in
- [x] A present but stale cookie still goes to the API
- [x] Checked by hand in the browser

## Comments

- `hasSessionCookie` in `apps/web/lib/api.ts` checks for a value, not just the cookie's name, because a cookie cleared in the same request reads as an empty string.
- Reference: `apps/web/node_modules/next/dist/docs/app/api-reference/functions/cookies.md`.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- Signed out, the landing page and a dashboard address made no API request; the dashboard address went to sign-in. A stale cookie still made one `users/me` request. Signed in, the landing page shows Dashboard.
