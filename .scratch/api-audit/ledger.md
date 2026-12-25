# API audit ledger

Every finding of the API audits and what was decided. `/api-audit` reads this before it looks at code and updates it after.

- **open**: confirmed, waiting for the owner. **accepted**: to be built. **fixed**: gone, with the commit.
- **declined**: real, but the owner chose not to. **rejected**: not true, or not worth anything.
- A declined or rejected finding comes back only when its "Reopen when" is true.

The entries up to A-19 come from the two passes before the skill existed: [row reads](../row-reads/report.md) (24 December 2026) and [limits](../limits-audit/report.md) (25 December 2026). What those passes built is in their `issues/` folders and is not repeated here. In the entries from A-22 on, `api/`, `web/`, `shared/` and `co/` are short for the folders named at the top of the report they link to. A "Reopen when" marked * was written with the skill, not said by the owner.

## Open

| Id | Finding | Where | Evidence | Source |
|---|---|---|---|---|
| A-01 | A Re-check, or scoring after a submit, may stall while nobody is on the page: Cloud Run gives no CPU between requests | `recheck/recheck.service.ts`, `embedding-match/match-scoring.processor.ts` | Unproven: needs a test on the deployed app (`docs/feature-backlog.md`, "Re-check may stall") | limits, A |
| A-31 | Publishing a form traps applicants who are filling it in | `api/applications/applications.service.ts`, `api/applications/applications.repository.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) |
| A-33 | The password reset email is sent after the reply | `api/auth/password-reset.controller.ts`, `api/auth/password-recovery.service.ts` | Unproven | [audit 2026-12-25](2026-12-25/report.md) |
| A-60 | Half an emoji in a name or an answer may still make a submit fail: the fix for A-44 cleans the CV text only. It would take a hand-made request | `shared/answers.ts`, `shared/applications.ts` | Unproven: not tried | [audit fixes, ticket 11](../audit-fixes/issues/11-broken-characters-in-a-cv-do-not-block-a-submit.md) |
| A-61 | Sign-out ignores the API's answer: on a 5xx or a 429 the browser is signed out, but the session may stay valid on the server until it expires | `web/app/actions/auth.ts` (`signOut`) | Traced | review of the audit fixes, 2026-12-25 |
| A-62 | Eight more places catch a failed call without passing on Next.js's redirect first, so an ended session may briefly show "Check your connection" | `web/components/dashboard/`: `candidate-activity`, `highlighted-questions-picker`, `rating-control`, `rating-criteria-section`, `requirements-editor`, `screening-rules-editor`, `recheck-control`, `download-file-button` | Traced | review of the audit fixes, 2026-12-25 |

## Accepted

Accepted by the owner on 25 December 2026, as recommended in the [audit report](2026-12-25/report.md). "When" is the order proposed there.

| Id | Finding | Where | Evidence | Source | When |
|---|---|---|---|---|---|
| A-21 | One failed read replaces the whole dashboard, sidebar included, with Next.js's own error page: `apps/web/app` has no `error.tsx` | `apps/web/lib/dal.ts` (every read that throws), `apps/web/app/(dashboard)/layout.tsx` | Reproduced in a small copy of the page structure, not in the real app. `(dashboard)/error.tsx` alone is not enough when the whole API is down, because the layout reads the API too | trial of this skill, `overview` unit | Now (with A-27) |
| A-23 | An old board undoes a colleague's reject or hire | `api/pipeline/pipeline.service.ts`, `api/pipeline/pipeline.repository.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-24 | Saving one field puts back old values of the others | `web/components/dashboard/jobs/job-details-form.tsx`, `web/app/actions/jobs.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-26 | The reason a publish was refused disappears | `web/app/actions/forms.ts`, `web/components/dashboard/jobs/form-builder/form-builder.tsx` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-27 | A failed call replaces the page, or says nothing | `web/components/dashboard/jobs/form-builder/form-builder.tsx`, `web/components/dashboard/members/member-actions.tsx` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-28 | Some valid CVs are refused and deleted | `api/storage/file-sniff.ts`, `api/applications/applications.service.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-29 | A CV that could not be read once is never read again | `web/lib/cv-reader.ts`, `web/components/apply/upload-control.tsx` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-32 | A queue that fails to connect at startup never recovers | `api/recheck/recheck.module.ts`, `api/embedding-match/match-scoring.queue.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-34 | A silent mail server holds sign-up for 90 seconds | `api/app.module.ts`, `api/auth/credentials.service.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-35 | A silent bucket holds a submit with no limit | `api/storage/storage.service.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-36 | One script can take uncached public pages down for everyone | `web/lib/public-jobs.ts`, `api/common/trusted-client-throttler.guard.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now (after A-47) |
| A-38 | "Create" again after a lost reply makes a second company or Job | `api/companies/companies.service.ts`, `api/jobs/jobs.service.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now (with A-27) |
| A-40 | A refused file drop still sends the hidden file | `web/components/apply/upload-control.tsx` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-42 | A failed color request takes down the whole apply page | `web/app/(public)/[companySlug]/layout.tsx`, `web/lib/public-jobs.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-43 | A lost reply to open, close or publish leaves the public page old | `web/app/actions/jobs.ts`, `web/app/actions/forms.ts` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Now (with A-47) |
| A-44 | Half an emoji in a CV makes every submit fail | `shared/cv-text.ts`, `api/applications/applications.repository.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-47 | One sign-in clears every company's cached public pages | `web/app/actions/auth.ts`, `web/app/actions/companies.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-48 | Opening a candidate sends two requests it does not need | `co/jobs/[jobSlug]/candidates/[applicationId]/page.tsx`, `web/components/dashboard/candidates/candidate-detail.tsx` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-49 | Back to the overview sends one request too many | `web/components/dashboard/overview/refresh-when-shown-again.tsx` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Now |
| A-22 | An old form page overwrites or publishes a colleague's draft | `api/forms/forms.service.ts`, `api/forms/forms.repository.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-25 | An old Requirements page drops a colleague's addition | `api/jobs/jobs.service.ts`, `shared/jobs.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-30 | Sending an application again says the CV failed | `api/applications/applications.service.ts`, `api/applications/applications.repository.ts` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-37 | A note is saved twice, or its text is lost | `web/components/dashboard/candidates/candidate-activity.tsx`, `api/pipeline/pipeline.repository.ts` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-39 | A refused save throws away unsaved Screening rules | `co/jobs/[jobSlug]/settings/page.tsx`, `web/app/actions/jobs.ts` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-50 | The company list is asked for on page clicks that hardly use it | `web/components/dashboard/company-page.tsx`, `web/components/dashboard/jobs/job-page.tsx` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-51 | "Seen" is sent again for candidates already seen | `web/components/dashboard/candidates/mark-seen.tsx`, `web/components/dashboard/candidates/candidate-detail.tsx` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-52 | The dashboard asks for the user and the companies separately | `web/app/(dashboard)/layout.tsx`, `web/lib/dal.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Next |
| A-41 | A Re-check while the embedder is down wipes match scores | `api/recheck/recheck.service.ts`, `api/embedding-match/embedding-match.service.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Later (before Layer 3 goes live) |
| A-45 | Removing and uploading a logo at once loses it | `api/companies/companies.service.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Later |
| A-46 | Publishing while someone saves Screening rules can break a rule | `api/forms/forms.service.ts`, `api/jobs/jobs.service.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Later |
| A-53 | Opening a file loads the whole candidate first | `web/app/(viewer)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/files/[fileId]/page.tsx`, `web/components/dashboard/candidates/file-viewers.tsx` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Later |
| A-54 | Settings asks for a Re-check status it already knows | `web/components/dashboard/jobs/settings/recheck-control.tsx` | Traced | [audit 2026-12-25](2026-12-25/report.md) | Later |
| A-55 | Confirming an email address takes 3 requests, not 1 | `web/app/(auth)/verify-email/page.tsx`, `web/app/actions/email-verification.ts` | Measured | [audit 2026-12-25](2026-12-25/report.md) | Later |
| A-59 | A Job edit or company settings save whose reply is lost leaves the old text on the public pages until their cache expires (the `hours` profile). Before A-47 was fixed, the next sign-in happened to clear it. Fix: the rule Open, Close and Publish use, `refreshesPublicPages` in `shared/public-refresh.ts` | `web/app/actions/jobs.ts`, `web/app/actions/companies.ts`, `web/lib/public-jobs.ts` | Traced | [audit fixes, ticket 06](../audit-fixes/issues/06-public-pages-refresh-only-when-they-should.md) | Later |
| A-05 | Uploads that are never submitted stay in the bucket and in `files` | `storage/`, `docs/db-schema.md` §9 | Traced | both passes | Not set |
| A-06 | The web app no longer calls `GET .../recheck` (the count); remove it or keep it | `recheck/recheck.controller.ts` | Traced (limits ticket 09) | limits, handoff | Not set (remove the route) |
| A-20 | "Mark all as seen" also marks Applications that arrived after the page was loaded, and nothing tells the Member | `overview/overview.service.ts` (`markAllSeen`), the overview and "Show all" pages | Measured by replaying the steps in SQL. Built as specified (`.scratch/dashboard-overview/spec.md`), so it is the owner's call. Fix: send back the time the list was read, taken before the queries, and store `GREATEST(stored, LEAST(now, sent))`. Take that time a few seconds early: `submitted_at` is the start of the submit's transaction, so one that commits just after the read would still be hidden (audit 2026-12-25) | trial of this skill, `overview` unit | Not set |

## Fixed

| Id | Finding | Fixed by |
|---|---|---|
| A-04 | An interviewer's "Waiting for your rating" read about 7,500 index entries in each of two queries | Limits ticket 08: 237 in each on the audit database (25 December 2026) |

## Declined

| Id | Finding | Reason | Reopen when |
|---|---|---|---|
| A-07 | Make the idle queue poll less (`drainDelay`) | The API scales to zero, so an idle instance does not poll | The API keeps CPU always allocated |
| A-08 | Store rating and match summaries on `applications` | Dropped for now: every rating would lock and rewrite the Application row | * Sorting or filtering the board on the server is planned |
| A-09 | Poll a running Re-check less often than every 1.5 s | The polls may be what keeps the run going (A-01) | A-01 is settled |
| A-10 | Exact New applications totals above 99 | The owner accepted "99+" | * The owner asks for exact totals |
| A-03 | The board's missed-must-have and match-score reads grow with the company, not the Job (`pipeline/pipeline.repository.ts`) | 16,523 index entries a board read in `company-1`, but the whole board takes 7 ms in the database. Declined on 25 December 2026, as recommended | * One company reaches tens of thousands of Applications, or the board feels slow |

## Rejected

| Id | Finding | Reason | Reopen when |
|---|---|---|---|
| A-11 | Page the board | At 312 Applications per Job, a page of 50 plus stage counts read more rows than the unpaged query | * Jobs reach the thousands |
| A-12 | Keep a counter of Applications on the Job | Every submit would lock the Job row | - |
| A-13 | Raise BullMQ's `stalledInterval` | A killed job was still not recovered after 200 s | - |
| A-14 | Lower the 100,000 cap on pending email tokens and OIDC states | A flood would push out real users' links sooner | - |
| A-15 | Page the members list | Companies have 1 to 5 Members | * Companies with dozens of Members |
| A-16 | Shorten session lifetimes, or merge more of the session and membership lookups | Already one statement each | - |
| A-17 | Clean up expired sessions and tokens on a schedule | Each write already deletes the expired ones | - |
| A-18 | Trim the Job list response | Whole rows, but only for a few Jobs | * Companies with dozens of Jobs |
| A-19 | Shorten the public pages' one-hour cache | Every edit in the app already expires it | - |
| A-02 | Add an index on `applications (job_id, id)` so a Re-check chunk stops reading the whole Job | Tried in the audit of 2026-12-25: the first chunk reads as much as before (1,799 buffers at 312 Applications), later ones a little less, and the queries take 0.1 to 1.6 ms | * Jobs reach the thousands |
| A-56 | Check the startup probe every 2 s, not 10 s, to shorten a cold start | Left out by the bar: a wait nobody has measured (audit 2026-12-25, question 3) | * Cloud Run's "Container startup latency" graph shows about 10 s |
| A-57 | Make the link-trimming pattern in `packages/shared/src/cv-contacts.ts` linear | Only a deliberately crafted CV text is slow (about 1 s at the 50,000 character cap); fits no rule of the bar. The one-line fix is in the report of 2026-12-25, section 4 | * That file is edited anyway, or someone abuses it |
| A-58 | `GET /companies` reads every membership on the platform | Only while the table is tiny: with 5,000 more companies Postgres uses an index and reads 1 row (audit 2026-12-25) | - |
