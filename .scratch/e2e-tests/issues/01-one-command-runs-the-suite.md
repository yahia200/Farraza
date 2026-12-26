# 01: One command runs the suite

**What to build:** `pnpm e2e` prepares everything, runs one small test against the real web app and API, and stops what it started. Spec: "Setup", "Settings". Stories 1, 2, 3.

- New package `apps/e2e` with its config, a script that prepares and starts, and two first tests: the sign-in page opens in the browser, and `GET /api/health` answers through the API.
- `scripts/local-db.mjs` holds the database helpers moved out of the audit skill's `lib.mjs`; the audit scripts import them from there.
- Mailpit in `docker-compose.yml`, behind the profile `e2e`.
- The fake embedder, answering `POST /api/embed` with vectors of one fixed length that depend only on the text. The API needs it, because Layer 3 is always on.
- The API runs with `NODE_ENV=production`, started from a folder without a `.env` file.
- The lock, in `.e2e/` of the main checkout, taken before anything is changed.
- Arguments after `pnpm e2e` go to Playwright, so `--grep` and `--repeat-each` work. `--no-build` skips the builds.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] With only Docker running, `pnpm e2e` ends green and leaves no process on ports 3100 to 3103. Check this on Windows: Playwright ignores `gracefulShutdown` there (https://playwright.dev/docs/test-webserver)
- [ ] It exits with an error when a test fails, and when a server doesn't start, with the server's last log lines
- [ ] A second run straight after the first is green
- [ ] It refuses a host other than `localhost` and a database or bucket name without the E2E prefix, each seen refusing
- [ ] It stops with a clear message when the dev API is on port 3001, and when Docker isn't running
- [ ] The development database and buckets are unchanged after a run: compare row counts and object counts before and after
- [ ] With `pnpm dev` stopped but `apps/api/.env` present, the API uses the E2E database. Prove it by the rows a test creates
- [ ] Nothing comes from `apps/api/.env`: with one required variable left out of the script, the API refuses to start instead of taking it from there
- [ ] A second `pnpm e2e` from another worktree stops with "another E2E run is in progress" and the first run stays green. After a run is killed, the next one starts
- [ ] A run leaves `git status` as it was, `apps/api/migrations/` included
- [ ] The API refuses to start in this setup when one sign-in store is not registered. Shown once by leaving one out
- [ ] `docker compose up -d` doesn't start Mailpit
- [ ] The audit's `scale-db.mjs` and `measure.mjs` still run
- [ ] `test-results/`, `playwright-report/` and `.e2e/` are in `.gitignore`
- [ ] The build time and the test time are recorded below

## Comments
