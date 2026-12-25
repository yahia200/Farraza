# Across units

Read at 9b6fb48, from the flow tables of all 18 reports plus searches over `apps/web` and `apps/api/src`. These are candidates until a verifier has checked them.

## 1. One page whose layout, page and components fetch the same thing

- **Finding: `GET /companies` is asked on every click between company pages, mostly for the viewer's role.** `CompanyPage` (`apps/web/components/dashboard/company-page.tsx:40`), `JobPage` (`components/dashboard/jobs/job-page.tsx:43`) and the candidate sheet (`candidates/[applicationId]/page.tsx:25`) all call `getCompany`, which reads the whole list. The layout's copy is not reused on a link click. Reported separately by `candidates` (sheet), `overview` (Show all) and `companies` (Members); the cause is one.
- Within one render nothing is fetched twice: the layout and the page share each private-cached read.

## 2. Work every request pays, times the requests per page

- **Finding: the dashboard layout always sends `/users/me` and `/companies` together**, on each full load and each save that renders the layout again. Reported by `companies` and `platform`.
- Per request: 1 statement for the session, 1 for the membership on company routes, the limiter in memory. Nothing to save there (A-16).

## 3. The same rule or query kept in two places

- Looked, nothing to report. The Re-check's count and selection repeat one WHERE block in pairs (`recheck/recheck.repository.ts`, `countNeeding`/`findNeeding` and the two `WithScores` ones); they are identical today, apart from the cursor, and a comment on each says so. The Unseen rule has one definition (`overview/overview.repository.ts`, `unseen`).
- Watch: the fix for "seen is sent again" would add a second, partial copy of the Unseen rule.

## 4. Work in flight when the instance stops, and the cold start

- **Finding: the password reset email is a second feature with A-01's cause** (work after the response). A search for `setImmediate`, timers and unawaited promises in `apps/api/src` finds no other of our own; the reset one is inside `@nestjs/authentication`. The queues are A-01 itself.
- Cold start: the startup probe candidate from `platform`.

## 5. A problem in one unit that the same pattern causes in others

- **Finding: saves that do not say what they were based on.** Board move, form draft, Requirements, Job details, company settings. Rating Criteria, Screening rules and Highlighted questions replace a list too, but `docs/db-schema.md` §7 records that as decided.
- **Finding: Server Action calls without a `catch`.** `form-builder`, `job-details-form`, `new-job-dialog`, `add-member-dialog`, `member-actions`, `nav-user`, `onboarding-choice`, step 1 of `add-company-wizard`, and the four auth forms. Every other caller has one.
- **Finding: calls to another service with no time limit of ours.** Bucket (`storage/storage.service.ts:35`) and mail (`app.module.ts`, `SmtpTransport`). The embedder has one (60 s).
- **Two findings that depend on each other.** `revalidatePath('/', 'layout')` runs in 18 places and may expire every public page. If so, it also hides the stale public page after a lost open, close or publish answer: narrowing it makes that one last its full hour. Fix them together.
