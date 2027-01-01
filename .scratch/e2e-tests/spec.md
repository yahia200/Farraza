# End-to-end tests

Status: resolved

Written on 2026-12-26 against `2732302` (`staging`). Reviewed with the owner the same day: decisions D6 to D16.

## Problem Statement

The current tests are reliable but stop short of the places where Farraza breaks.

- **No query has run on Postgres in a test.** Services are tested on hand-written fakes, and repository specs record SQL instead of running it. Line coverage is 7% for the Jobs and Re-check repositories and 10% for Forms.
- **Who gets refused is hardly tested.** Every company route is declared `@Can.Anyone()`, and the real refusal happens in the guard and the services. `members.service.ts` has 7% line coverage, `company-member.guard.ts` 18%, and the per-visitor rate limiter 0%.
- **The web app has no tests.** Pages, Server Actions and page caching are checked by hand, once.
- **Hand checks are lost.** The 16 audit-fix tickets were checked with a throwaway database and a proxy that broke calls on purpose. Neither is in the repo, so none of those checks can be repeated.
- **The API tests can pass on old shared code.** They import `@repo/shared` from its built `dist/`. On 26 December that build was 40 minutes older than the last shared change: all 938 API tests passed, while a type check of the API and the web app failed. After a rebuild both are clean.

15 of the 25 possible bugs in the [25 December audit](../api-audit/2026-12-25/report.md) need two people, a failed or lost call, or a stale page. The current tests are not built to produce those.

## Solution

One command starts the real web app, API, Postgres, object storage and a test mailbox, runs a Playwright suite against them, and stops what it started. It never touches the development database or buckets. Claude runs it, reads the result, and says whether the app, the test or the setup is at fault.

A second, fast command runs lint, types and the existing tests, always on a fresh build of the shared package.

## User Stories

**Running the tests**

1. As the owner, I want one command that needs only Docker running, so that nobody has to remember a setup.
2. As the owner, I want test runs to leave my development data alone, and to stop with a clear message when `pnpm dev` is running.
3. As the owner, I want a failure to come with a recording of what happened, so that it can be explained without guessing.
4. As the owner, I want a test that passes only sometimes to count as a failure, so that I can trust a green run.
5. As the owner, I want to be told when a known, unfixed problem has been fixed, so that its record gets closed.
6. As the owner, I want the fast checks to use current shared code, so that a green run means something.
17. As the owner, I want to know before a release that the new version works on an upgraded database with old data in it.

**What the tests protect**

7. As a recruiter, I want the whole path from sign-up to a hired Candidate to keep working.
8. As a Company, I want nobody outside it to read or change anything of ours, even with a correct id.
9. As an owner, I want each role to do only what it is allowed to, whatever the screen offers.
10. As a recruiter, I want two people acting at the same moment to end in one clear result.
11. As a recruiter, I want the board, the overview and the New applications list to show the right Applications.
12. As an Applicant, I want to apply with a CV, and to be told clearly when something is refused.
13. As a User, I want sign-in, sign-out, email verification and password reset to work, and to work only once where they should.
14. As a Member, I want a clear message when a call fails, and my typed text still there.
15. As an Applicant, I want public pages to show what the Company last published, and nothing it has not.
16. As a recruiter, I want Re-checks and match scores to finish and show up.

## Approved decisions

The owner approved all five as recommended on 2026-12-26.

| # | Decision | Chosen | Not chosen | Why |
|---|---|---|---|---|
| D1 | Test runner | **Playwright 1.66.1** for both API and browser tests | Vitest with `supertest` for the API, Playwright for the browser | One setup, one report, and an API helper can prepare a browser test. [API testing](https://playwright.dev/docs/api-testing) |
| D2 | Browser | **Playwright's own Chromium** | The installed Chrome (`channel: 'chrome'`) | The version is fixed by the package, so a Chrome update can't change a result. Costs a download. [Browsers](https://playwright.dev/docs/browsers) |
| D3 | Place | **A new package, `apps/e2e`** | A folder in `apps/web` | It tests both apps, and Vitest's `**/*.spec.ts` in `apps/api` can't pick its files up. `pnpm-workspace.yaml` already includes `apps/*` |
| D4 | Test emails | **Mailpit 1.35.1** in Docker | Read the link from the API's log | The real SMTP code runs, and its [API](https://mailpit.axllent.org/docs/api-v1/) can be searched. Costs one more container |
| D5 | Playwright's AI agents | **Not used** | Add the planner and generator later | The healer edits a failing test and re-runs it until it passes, which can hide a real bug. [Agents](https://playwright.dev/docs/test-agents) |

Approved in the review of the same day:

| # | Decision | Chosen | Not chosen | Why |
|---|---|---|---|---|
| D6 | Layer 3 | **Always on**, with the fake embedder | A second pass with it off | The owner's call: assume it is always on. One pass is simpler and faster |
| D7 | Mode of the API | **`NODE_ENV=production`** for every test, on this computer | `NODE_ENV=test`; tests against the live site | The sign-in package refuses in-memory stores only in production mode. The live site would get fake Companies and real emails |
| D8 | Before a release | The suite runs on a database **upgraded from `main`'s contract, with old data in it** | A fresh database only | New code would never meet an upgraded database. A required column without a default works on an empty table and fails on a full one |
| D9 | A running `pnpm dev` | The command **stops and says so** | A separate build folder for the API | The owner doesn't need to work during a run |
| D10 | Two runs at once | **A lock**; the second run stops | Ports and databases per worktree | A second run would drop the first one's database |
| D11 | Rules that depend on time | **One helper that makes a Job or an email link older** | No test | 14 days or an hour can't be waited for |
| D12 | `openFinding` | Takes **today's wrong result and the fixed one** | One assertion that must fail | An assertion can fail for another reason, which would look like the known bug |
| D13 | Findings in ticket 12 | A-59 and A-61 added | A-45 and A-46 | Those two depend on timing, so they would report "looks fixed" by chance |
| D14 | Before a push to `main` | Claude checks for a **green release run of the same files** and tells the owner if there is none | A Git hook | A hook would also block small documentation pushes |
| D15 | "The same files" | Files are compared, not commits. `docs/`, `.scratch/`, `.trail/`, `.claude/` and Markdown files don't count | The exact commit | A merge can make a new commit with identical files |
| D16 | Dragging a card | One browser test | The menu only | A Move can be made both ways |

This goes further than the audit-fixes choice of 25 December (existing test seams only, no test setup in the web app). `apps/web` still gets no unit tests or DOM environment.

## Implementation Decisions

No change to the database schema. No product code changes, except an accessible name where a control has none.

**New dependencies**, all in `apps/e2e`: `@playwright/test` 1.66.1 (new to the repo) and `@aws-sdk/client-s3` (already used by the API). New container: `axllent/mailpit:v1.35.1`.

### Setup

- **Order.** `pnpm e2e` runs a Node script that prepares everything and only then starts Playwright. Playwright starts its `webServer` before its global setup ([`tasks.ts`](https://github.com/microsoft/playwright/blob/release-1.66/packages/playwright/src/runner/tasks.ts), `createGlobalSetupTasks`), and the API can't start without its database.

  1. Take the lock, before anything is touched. Check that Docker answers and that no dev API is on port 3001. Find Postgres by its port, not by the Compose project name, which differs in a git worktree. Start what is missing.
  2. Drop and rebuild `farraza_e2e` from this checkout's contract, and an empty `farraza_e2e_queue`. Pass `--db` and `--no-advance-ref`, as the audit's `scale-db.mjs` does: otherwise `prisma db update` can write files under `apps/api/migrations/`.
  3. Create or empty the E2E buckets, with their CORS rules and public policy.
  4. Build the shared package, the API and the web app.
  5. Start Playwright, which starts the servers and the fake embedder ([web server](https://playwright.dev/docs/test-webserver)), runs the tests and stops them.

- **Never on real data.** The script accepts only `localhost` and only names that start with `farraza_e2e` or `farraza-e2e`. It passes every variable itself. That alone is not enough for the API: dotenv fills in any variable that is **missing**, so one the script forgets would come from the real `.env`. Both `ConfigModule` and `src/prisma/db.ts` look for `.env` in the working folder, so the API is started from a folder without one. The web app reads two variables and both are passed; Next.js looks at `process.env` first (`apps/web/node_modules/next/dist/docs/app/guides/environment-variables.md`, "Environment Variable Load Order").

- **Own ports and names.**

  | Part | Address |
  |---|---|
  | Web app (`next start`) | `http://localhost:3100` |
  | API (`node dist/main.js`) | `http://localhost:3101` |
  | Fault proxy, between web app and API | `http://localhost:3102` |
  | Fake embedder | `http://localhost:3103` |
  | Second API, for which the Beta is full (added with the [beta](../beta/spec.md)) | `http://localhost:3111` |
  | Mailpit | SMTP 1025, API 8025 |
  | Databases | `farraza_e2e`, `farraza_e2e_queue` |
  | Buckets | `farraza-e2e-bucket`, `farraza-e2e-public-bucket` |

  The buckets need CORS rules of their own, because `docker/rustfs-cors.json` allows port 3000 only. `localhost` matters: the session cookie is `__Host-` and `Secure`, which Chromium accepts over HTTP only there (from the December checks, which ran this way).

- **Production build of the web app**, as Next.js recommends for E2E (`apps/web/node_modules/next/dist/docs/app/guides/testing/playwright.md`). Public page caching behaves differently in `next dev`. `next build` and a running `next dev` don't collide (`.../app/api-reference/cli/next.md`).
- **The API runs with `NODE_ENV=production`** (D7). That demands an `https://` logo address (`apps/api/src/config/env.schema.ts`), so `S3_PUBLIC_URL` is an invented one, `https://logos.farraza-e2e.test`. Only the browser loads logos, so the browser fixture catches that address, reads the image from the E2E public bucket and answers with it (`route.fulfill`, [Route](https://playwright.dev/docs/api/class-route)). Changing the address with `route.continue` doesn't work: the docs require the same protocol.
- **Building the API empties `apps/api/dist`** (`deleteOutDir`), which a running `pnpm dev` uses. If the dev API is on port 3001, the script stops and says so (D9).
- **Lock and kept files.** They live in `.e2e/` in the main checkout, ignored by Git and found with `git rev-parse --git-common-dir`, so every worktree sees the same ones. The lock names the process that holds it; a lock whose process is gone is taken over.
- **Mailpit sits behind a Compose profile**, so `docker compose up -d` doesn't start it ([profiles](https://docs.docker.com/compose/how-tos/profiles/)).
- **Shared database helpers.** `run`, `prisma`, `container`, `psql` and `dbUrl` move from the audit skill's `lib.mjs` to `scripts/local-db.mjs`, and both use them. An app should not import from a skill folder, and two copies would drift.

### Release run

`pnpm e2e --release` is the full run on an upgraded database (D8).

1. `git fetch`, then read `main`'s contract from `origin/main`. The local `main` can be behind: it was on 26 December.
2. If a kept copy has the same `storageHash` as that contract, restore it. Otherwise build an empty database from that contract and say in the result that no old data was tested.
3. Show the plan of `prisma db update --dry-run`, then apply it. If Prisma asks about losing data, stop and show the question. Never answer it with `--delete`.
4. Run the whole suite on the upgraded database, plus one `@upgrade` test that signs in to an old Company and opens its overview and board.

After every green full run, a copy of `farraza_e2e` is kept, one per `storageHash`, with the sign-in of its old Company. It holds invented data only. Files aren't kept, because each run empties the buckets, so the `@upgrade` test opens no CV and expects no logo.

**Tried on 26 December 2026** on a throwaway Postgres container, from `main`'s contract to `staging`'s:

- `prisma db update --to <hash>` does **not** work: `MIGRATION.REF_NOT_FOUND`, although `migrations/snapshots/` has that contract.
- It works with a second config file (`--config`) that points at `main`'s `contract.prisma`, `contract.json` and `contract.d.ts`, written to an ignored folder from which `prisma/config` can be imported (`apps/api/node_modules/.e2e-upgrade/` in the trial).
- The upgrade planned 4 operations: two columns, one index dropped and one created. `pg_dump` and `pg_restore` of the upgraded database passed `prisma db verify`. The tables were empty, so an upgrade with rows is not yet shown.

**Backfills are not covered.** They stay on the release checklist.

**Is this version tested?** A green release run writes a fingerprint of the files it ran on: every tracked file except those in D15. A run with uncommitted changes to files that count writes none. `pnpm e2e --status` compares the current files with it. Claude runs that before any push to `main` and tells the owner when there is no match; the owner decides. An urgent fix needs only `@smoke` and its area.

### How a test is written

- **Every test makes its own Company, Users and Jobs** through the API, with random names. Nothing is shared or cleaned up, so tests run in parallel and in any order; the next run drops the database.
- **Every test is its own visitor.** Sign-up and submit allow 5 calls per 10 minutes per visitor. API calls send `x-client-ip` with the test's `INTERNAL_API_SECRET`. The address must be a valid IPv4 one: the limiter ignores anything that isn't an IP address and counts IPv6 addresses by subnet (`apps/api/src/common/trusted-client-throttler.guard.ts`). Browser contexts send `x-forwarded-for`, which `next start` keeps when present (`apps/web/node_modules/next/dist/server/base-server.js:620`).
- **Find things as a person does:** `getByRole` with the visible name. With Cache Components the previous page stays hidden in the DOM; `getByRole` skips it, while `getByLabel` and `getByText` need `.filter({ visible: true })` (`apps/web/node_modules/next/dist/docs/app/guides/preserving-ui-state.md`, "Testing").
- **Check what a person or caller can observe:** a page, a response, an email. Tests don't read the database.
- **One helper may write to it** (D11): it makes a Job or an email link older. It takes no SQL from a test, refuses any database but `farraza_e2e`, and the result is still checked through the page or the API.
- **No fixed waits.** Wait for a visible result.
- **Invented CVs only,** committed as small PDF and DOCX files. `test/cvs/` holds real personal data and is never used.

### Fault proxy

A small Node server that passes everything through until a test adds a rule: refuse, delay, answer 5xx, or **let the API do the work and drop its reply**. It also counts requests.

A rule belongs to one test, or parallel tests would break each other. It matches the visitor's address, which the web app forwards on every personal call. Cached public reads carry no address, so those match by the Company's slug in the path.

### Known problems

Open audit findings go in through a helper `openFinding('A-37', { today, fixed })`, with one assertion for today's wrong result and one for the right one:

| What is seen | Result |
|---|---|
| Today's wrong result (two notes) | Passes |
| The right result (one note) | Fails: "A-37 looks fixed: remove `openFinding` and update the ledger" |
| Anything else (no notes) | Fails as a broken test |

Both can't hold at once; the helper fails if they do.

Playwright's own `test.fail()` was considered. It accepts **any** failure in the test, so a broken setup would look like the known bug ([annotations](https://playwright.dev/docs/test-annotations)).

### Settings

- Retries 0, so an unstable test stays visible. `forbidOnly` on, `fullyParallel` on.
- `trace: 'retain-on-failure'` and a screenshot on failure ([trace viewer](https://playwright.dev/docs/trace-viewer-intro)).
- Two reporters: `list` for reading, `json` to a file for Claude.
- Tags: `@smoke` for the main journey, one per area (`@apply`, `@auth`, `@roles`, ...) for `--grep`, and `@upgrade` for the release run only.
- `pnpm e2e` is not a Turborepo task. A cached result of a live run would be worthless.

### Test flow

| When | What runs |
|---|---|
| Every change | `pnpm check`: lint, types and the existing tests |
| A feature is finished | `pnpm e2e --grep "@smoke\|@<area>"` |
| Before `staging` goes to `main` | `pnpm e2e --release`, everything on an upgraded database |
| Before any push to `main` | `pnpm e2e --status` |
| An urgent fix | `pnpm e2e --grep "@smoke\|@<area>"` |

When a test fails, Claude:

1. Reads the JSON result, the screenshot and the trace.
2. Runs that test alone, ten times (`--repeat-each=10`).
3. Says which it is: **the app**, **the test** or **the setup**, with the evidence.
4. Fixes a test or setup fault. An app fault is reported before anything is changed.

A check is never loosened, skipped or given a longer time limit just to pass. If expected behaviour really changed, the change to the test is named in the summary.

These rules live in a project skill, `.claude/skills/e2e/`, so every session follows them.

## Testing Decisions

The tests are the deliverable, so each one has to prove it can fail. Before a test counts as done, break the thing it protects (for example remove the guard, or drop the condition from the `UPDATE`), see it fail for the right reason, and restore the code. The ticket records what was broken.

| Ticket | Area | Seam |
|---|---|---|
| [02](issues/02-main-journey.md) | Main journey, sign-up to Hired | Browser |
| [03](issues/03-company-separation.md) | Company separation | API |
| [04](issues/04-roles.md) | Roles | API |
| [05](issues/05-races.md) | Two calls at once | API |
| [06](issues/06-lists-and-counts.md) | Board, overview, New applications | API |
| [07](issues/07-apply-page.md) | Apply page | Browser |
| [08](issues/08-accounts-and-limits.md) | Accounts and rate limits | Browser and API |
| [09](issues/09-failed-calls.md) | Failed calls | Browser with the fault proxy |
| [10](issues/10-public-pages-and-stale-screens.md) | Public pages, two people | Browser |
| [11](issues/11-background-work.md) | Re-check and match scores | Browser and API |
| [12](issues/12-open-findings.md) | Open audit findings | Browser |
| [15](issues/15-release-run.md) | Release run on an upgraded database | Setup, one browser test |

**Target:** the full run under 10 minutes and `@smoke` under 2, build excluded. These are targets, not measurements.

## Out of Scope

- **Google sign-in.** The provider's address is fixed inside `google()` (`apps/api/node_modules/@nestjs/authentication/dist/oidc/oidc.presets.js`), so a fake one needs a product change.
- **Vercel's own cache, Cloud Run, Neon and a real mail provider.** The suite runs on this computer only.
- **Safari and Firefox.** As far as I know, Safari refuses `Secure` cookies on `http://localhost`, so it would need HTTPS first.
- **The API with Layer 3 switched off** (D6). Re-check then uses other queries (`countNeeding` and `findNeeding`), and no score is queued or shown.
- **The live site.** Nothing here runs against production.
- **Backfill scripts.** Prisma's `db update` doesn't run them.
- **Match quality.** The fake embedder proves that scores are stored and shown, not that they are good.
- **A silent storage or mail server.** The December audit checks measured those time limits.
- **GitHub Actions.** The repo has no workflows; the command is written so that one could call it later.
- **Screenshot comparison, load tests and accessibility audits.**
- **Fixing any open finding.** Ticket 12 only records them.

## Further Notes

- **Two calls at once is a matter of luck.** Each race test repeats its race 10 times. A pass makes a race bug unlikely; it doesn't rule one out.
- **Findings that stay out:** A-31 and A-33 wait for the owner, so there is no agreed behaviour to test. A-45 and A-46 depend on timing (D13). A-62 can show "Check your connection" for a moment in eight places after a session ends; ticket 08 avoids them.
- **After a schema change** an ordinary run needs nothing: the database is rebuilt from the contract. The upgrade itself is tested by the release run only.
- **A green run doesn't change production.** The owner still applies the schema change there by hand.
