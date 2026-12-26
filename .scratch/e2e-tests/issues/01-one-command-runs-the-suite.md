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

- [x] With only Docker running, `pnpm e2e` ends green and leaves no process on ports 3100 to 3103. Check this on Windows: Playwright ignores `gracefulShutdown` there (https://playwright.dev/docs/test-webserver)
- [x] It exits with an error when a test fails, and when a server doesn't start, with the server's last log lines
- [x] A second run straight after the first is green
- [x] It refuses a host other than `localhost` and a database or bucket name without the E2E prefix, each seen refusing
- [x] It stops with a clear message when the dev API is on port 3001, and when Docker isn't running
- [x] The development database and buckets are unchanged after a run: compare row counts and object counts before and after
- [x] With `pnpm dev` stopped but `apps/api/.env` present, the API uses the E2E database. Prove it by the rows a test creates
- [x] Nothing comes from `apps/api/.env`: with one required variable left out of the script, the API refuses to start instead of taking it from there
- [x] A second `pnpm e2e` from another worktree stops with "another E2E run is in progress" and the first run stays green. After a run is killed, the next one starts
- [x] A run leaves `git status` as it was, `apps/api/migrations/` included
- [x] The API refuses to start in this setup when one sign-in store is not registered. Shown once by leaving one out
- [x] `docker compose up -d` doesn't start Mailpit
- [x] The audit's `scale-db.mjs` and `measure.mjs` still run
- [x] `test-results/`, `playwright-report/` and `.e2e/` are in `.gitignore`
- [x] The build time and the test time are recorded below

## Comments

Done on 26 December 2026, on Windows 11.

**Times**

| Part | Time |
|---|---|
| Build, nothing cached (shared package, API, web app) | 22.5 s |
| Build, all from Turborepo's cache | 0.2 s |
| Databases and buckets | about 5 s |
| Tests: 2, servers starting included | 4 to 6 s |
| Whole command, all cached | 12 s |
| First run ever: Chromium download (about 460 MB) | 59 s |

**How each box was checked**

- **Only Docker running.** The owner's Postgres and RustFS were already up and were left alone. So the whole flow was run once on new containers with empty volumes, on spare ports under another Compose project (temporary edits, since removed). It started all three containers, was green and stopped them. No process was left on 3100 to 3103 after any run.
- **A failing test** (a heading that doesn't exist, in a temporary test): exit code 1, with a trace and a screenshot. **A server that ends early** and **one that never answers** (60 seconds): exit code 1 with the last log lines.
- **Refusals**, each with exit code 1 before anything was changed: the database `hiring`, the bucket `farraza-dev-bucket`, and storage on `s3.example.com`, each put in `settings.ts` for one run.
- **Dev API** was a stand-in server on port 3001. **Docker not running** was `DOCKER_HOST` pointing at a closed port; Docker Desktop itself was not stopped.
- **Development data.** `hiring` had no tables at all and both dev buckets were empty before the first run, so equal counts prove little. Postgres's own counters for `hiring` say 0 rows inserted, updated or deleted, before and after.
- **The E2E database is used:** a temporary test signed up through the API. Its User was in `farraza_e2e`, and its verification email was in Mailpit.
- **Nothing from `apps/api/.env`:** without `GOOGLE_CLIENT_ID` in the script, the API stops with "GOOGLE_CLIENT_ID: Invalid input". As a check on the check, the same run with an invented `.env` in the API's working folder was green.
- **Lock:** a second run from another worktree stopped with exit code 75, and the first stayed green (120 tests). A run was killed during its tests (only its main process); the next one, started at once from the other worktree, was green.
- **Mailpit:** `docker compose --dry-run up -d` doesn't name it.

**Different from the ticket: not every sign-in store is required**

| Store left out of `auth.module.ts` | API in production mode |
|---|---|
| Sessions, email tokens, OIDC states | Refuses to start |
| Refresh tokens, MFA | Starts |

`@nestjs/authentication` 1.1.0 asks only for the stores of features that are configured (`storageRequirements` in `dist/authentication.module-definition.js`), and `accessToken` and `mfa` are not. `.claude/rules/api.md` ("Stores") says the last two exist because the production check needs them, which this version doesn't do.

**Not checked:** Ctrl+C in a real terminal, and macOS or Linux.
