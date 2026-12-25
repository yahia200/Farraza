# 07: Higher limit for public page reads

**What to build:** Public pages stay up for Applicants while someone tries made-up addresses. The three public page reads (company, branding, Job) get their own limit of 1,000 requests per minute per route, up from 100. Finding A-36. Spec story 33.

The API counts all public page reads as one visitor, so one script can use up the limit for everyone. This raises the bar; it does not stop a larger script.

**Blocked by:** 06 (the spec's order: with the wide refresh still there, a blocked minute also takes down pages that were cached)

**Status:** resolved

- [x] The three reads allow 1,000 requests per minute per route
- [x] Uploads and submits keep their limits
- [x] Local check: after more than 100 made-up addresses in a minute, a real uncached page still loads; result recorded below
- [x] The API rules state the new limit, in the same commit

No automated test: it is a single route setting (spec, Testing Decisions).

## Comments

Built: `@Throttle({ default: { limit: 1000, ttl: minutes(1) } })` on `PublicCompanyController.list`, `PublicCompanyController.branding` and `PublicController.get`.

Why it works, in the installed `@nestjs/throttler` 6.8.0 (`apps/api/node_modules/@nestjs/throttler/`): `@Throttle()` changes the fields it lists (`README.md`, "Throttling specific routes"), the guard reads the handler's setting before the global one (`dist/throttler.guard.js`, `canActivate`), and the count is kept per controller class, handler and visitor (`generateKey`), not per address.

### Measured without a database

A throwaway Nest app with the built controllers, the real `TrustedClientThrottlerGuard` and the global 100 a minute. The service was a stand-in that answers 404 for made-up addresses, and every request came from one address with no `x-client-ip`, as the web app's cached reads do.

| Request | Result |
|---|---|
| A real Job after 150 made-up ones | 200, `X-RateLimit-Limit: 1000` |
| `GET` Job, company, branding | 1,000 allowed on each, then 429. Each route was still open after the one before it was blocked |
| `POST .../uploads` | 20 allowed, then 429 |
| `POST .../applications` | 5 allowed, then 429 |

### Steps for the local check (needs Postgres and the web app)

Not done: there is no local database now, so no page was loaded in the real web app. The box stays open.

1. Start the API and the web app. Have two companies, A and B, each with an open Job. Restart the API just before each run: the counts are in memory. Do not open B's public pages before step 3 (if you did, change B's color and the Job's title, which clears them).
2. Go through the web app, not the API: the web app's reads must be the ones counted. Finish within a minute of starting:

   ```bash
   for i in $(seq 1 150); do curl -s -o /dev/null "http://localhost:3000/made-up-$RANDOM-$i/job"; done   # Job and branding
   for i in $(seq 1 150); do curl -s -o /dev/null "http://localhost:3000/made-up-$RANDOM-$i"; done       # company and branding
   ```

3. In the same minute, open `/{B}` and `/{B}/{job}` in the browser. Look at the page, not the status: a failed page also answers 200.

| Do | Expect | Proves |
|---|---|---|
| Steps 1 to 3 | Both of B's pages show their content | the `@Throttle` lines on `list`, `branding` and `get` |
| The same with those three lines removed | B's pages show an error; the API answers 429 | the check itself can fail |

If the loops take longer than a minute, the second row will not fail: run them in parallel (`xargs -P 10`).

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

| Run | API reads in 2 seconds | Answered 429 | Another company's public pages |
|---|---|---|---|
| With the limit of 1,000 | 603 | 0 | both open |
| The same build with 100, as before | 604 | 304 | neither opens |
