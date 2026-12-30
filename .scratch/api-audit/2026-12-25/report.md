# API audit, 25 December 2026

`/api-audit deep`: all 9 units, each read by two reviewers who did not see each other's work, then every claim checked by a third agent that was not told the reviewers' reasoning.

## 1. Verdict

At `9b6fb48` (`staging`) there are **34 new findings: 25 possible bugs and 9 ways to save API requests**. No page is slow at normal size. The main problems are saves from an out-of-date page that silently undo a colleague's work, replies that get lost and make the retry do harm, and a few good CVs that are refused or never read. One call, `revalidatePath('/', 'layout')`, clears every company's cached public pages whenever anyone signs in.

**Not covered:** the five commits that are on `main` but not on `staging`. Two of them change audited code: `a58e16e` (Layer 3 scoring) and `4db2664` (CV names and places).

**Not measured:** Cloud Run, Neon, Vercel, the real bucket and the real mail provider. Also the two Google sign-in routes, because the script had no value for their parameter. Browser request counts come from small Next.js 16.5.3 apps built with the same page structure, not from the real web app. How often a reply is lost in production is unknown, and several findings depend on it.

### All findings on one page

"When" is my recommendation: **Now** is small and clearly worth it, **Next** is worth it after that, **Later** can wait, **You decide** depends on an answer in section 5.

| Id | Finding | Effort | When |
|---|---|---|---|
| A-22 | An old form page overwrites or publishes a colleague's draft | M | Next |
| A-23 | An old board undoes a colleague's reject or hire | S | Now |
| A-24 | Saving one field puts back old values of the others | S | Now |
| A-25 | An old Requirements page drops a colleague's addition | M | Next |
| A-26 | The reason a publish was refused disappears | S | Now |
| A-27 | A failed call replaces the page, or says nothing | M | Now |
| A-28 | Some valid CVs are refused and deleted | S | Now |
| A-29 | A CV that could not be read once is never read again | S | Now |
| A-30 | Sending an application again says the CV failed | S | Next |
| A-31 | Publishing a form traps applicants who are filling it in | M | You decide |
| A-32 | A queue that fails to connect at startup never recovers | S | Now |
| A-33 | The password reset email is sent after the reply (unproven) | S | You decide |
| A-34 | A silent mail server holds sign-up for 90 seconds | S | Now |
| A-35 | A silent bucket holds a submit with no limit | S | Now |
| A-36 | One script can take uncached public pages down for everyone | S | Now, after A-47 |
| A-37 | A note is saved twice, or its text is lost | M | Next |
| A-38 | "Create" again after a lost reply makes a second company or Job | S | Now, with A-27 |
| A-39 | A refused save throws away unsaved Screening rules | S | Next |
| A-40 | A refused file drop still sends the hidden file | S | Now |
| A-41 | A Re-check while the embedder is down wipes match scores | M | Later (before Layer 3 goes live) |
| A-42 | A failed color request takes down the whole apply page | S | Now |
| A-43 | A lost reply to open, close or publish leaves the public page old | S | Now, with A-47 |
| A-44 | Half an emoji in a CV makes every submit fail | S | Now |
| A-45 | Removing and uploading a logo at once loses it | S | Later |
| A-46 | Publishing while someone saves Screening rules can break a rule | M | Later |
| A-47 | One sign-in clears every company's cached public pages | S | Now |
| A-48 | Opening a candidate sends two requests it does not need | S | Now |
| A-49 | Back to the overview sends one request too many | S | Now |
| A-50 | The company list is asked for on page clicks that hardly use it | S, then M | Next |
| A-51 | "Seen" is sent again for candidates already seen | S | Next |
| A-52 | The dashboard asks for the user and the companies separately | S | Next |
| A-53 | Opening a file loads the whole candidate first | M | Later |
| A-54 | Settings asks for a Re-check status it already knows | S | Later |
| A-55 | Confirming an email address takes 3 requests, not 1 | S | Later |

### How to read a finding

- Paths: `api/` is `apps/api/src/`, `web/` is `apps/web/`, `shared/` is `packages/shared/src/`, `co/` is `apps/web/app/(dashboard)/dashboard/[companySlug]/`, `next-docs/` is `apps/web/node_modules/next/dist/docs/app/`.
- Evidence: **Measured** means something was run and counted, **Traced** means followed step by step in the code, **Unproven** means one test is still needed.
- Effort: S is up to about half a day, M is one to two days, L is more.
- **Deploy the API before the web app** for A-22, A-23, A-25 and A-37. Their request bodies are `strictObject`s, so an older API answers 400 to a field it does not know. The new fields must be optional.

## 2. Findings

### Possible bugs

#### A-22. An old form page overwrites or publishes a colleague's draft
- **What happens:** Two people have the same Job's form open. The second "Save draft" replaces the first person's questions, with no warning and no copy left on the server. "Publish" with no changes of your own publishes whatever draft is stored now, so a colleague's unfinished questions can go live.
- **Where:** `api/forms/forms.service.ts:46`, `api/forms/forms.service.ts:97`, `api/forms/forms.repository.ts:44`, `web/components/dashboard/jobs/form-builder/form-builder.tsx:200`
- **Evidence:** Measured. The real services ran in a rolled-back transaction: after both saves the row held only the second person's questions. An old page also made a version 3 without the questions published in version 2.
- **Change:** Send the draft's `updatedAt` **and** the published version the page was built from, with both save and publish, and answer the existing 409 when either has moved on. `updatedAt` alone misses the case where a colleague published in between. `publishForm` must pass on the `updatedAt` that its own save returned.
- **Effort and cost:** M. Drafts written by SQL seeds have microseconds and would always get the 409; drafts written by the app are fine. The refused person's edits stay in the browser backup (`use-form-backup.ts`).
- **Doc:** `docs/db-schema.md` §7 and `.claude/rules/api.md:89` (writes are conditional).

#### A-23. An old board undoes a colleague's reject or hire
- **What happens:** A colleague rejects a candidate while your board is open. You drag that candidate from the column you still see, it works, and the candidate is active again. The screen tells neither of you. The candidate's history does show both moves.
- **Where:** `api/pipeline/pipeline.service.ts:348`, `api/pipeline/pipeline.repository.ts:447`, `shared/applications.ts:58`, `web/app/actions/applications.ts:266`
- **Evidence:** Measured. Replayed with the real service: the status went from `rejected` back to `active`. The 409 "Someone else just moved this candidate" only covers the milliseconds between the API's own read and write.
- **Change:** Send the Stage the person was looking at as an optional `fromStageId`, and answer the existing 409 when it is not the current one. The action already refreshes the page on a 409. In `candidate-move.tsx`, send the `stageId` prop, not the optimistic one.
- **Effort and cost:** S. Someone on an old page has to move the card again.
- **Doc:** `docs/db-schema.md` §7, which already promises that concurrent moves get a 409.

#### A-24. Saving one field puts back old values of the others
- **What happens:** Fixing a Job's title also sends the old description, so a description a colleague rewrote is gone. Company settings do the same with the name and the color, and those show on public pages. One person alone can trigger it: open Settings, set a color from the overview, go back to Settings and rename.
- **Where:** `web/components/dashboard/jobs/job-details-form.tsx:38`, `web/app/actions/jobs.ts:85`, `web/components/dashboard/logo-form.ts:98`, `web/components/dashboard/branding-card.tsx`
- **Evidence:** Measured for the writes. The one-person case is Traced.
- **Change:** Send only the fields that changed. The API already accepts that. **Change the action together with the form:** `updateJob` turns a missing description into `null`, so changing only the form would wipe descriptions. `saveCompanyBranding` needs an optional `name`; it has a third caller in `add-company-wizard.tsx`.
- **Effort and cost:** S. Two people changing the same field still ends with the last save.
- **Doc:** `dirtyFields` in `apps/web/node_modules/react-hook-form/dist/types/form.d.ts:110`; `next-docs/guides/preserving-ui-state.md` for the one-person case. The logo part was fixed earlier: `.trail/learnings/2026-12-23-saving-company-settings-must-not-wipe-yahia.md`.

#### A-25. An old Requirements page drops a colleague's addition
- **What happens:** Two managers edit the Requirements. The second save becomes the newest version without the first one's addition, and Candidates are then checked against the shorter list. The old version stays in the database, but no page shows it.
- **Where:** `api/jobs/jobs.service.ts:235`, `shared/jobs.ts:68`, `web/app/actions/jobs.ts:289`, `web/components/dashboard/jobs/settings/requirements-editor.tsx:77`
- **Evidence:** Measured with the real `JobsService`. It only applies below 100 Applications, where Requirements can still be edited.
- **Change:** Send the version the editor started from and answer the existing 409 when it is not the latest. Keep the check for an unchanged list first. The editor must also keep the unsaved list on that 409 and offer the new version; today the refresh would throw it away (same cause as A-39).
- **Effort and cost:** M, because of the editor part.
- **Doc:** `docs/db-schema.md` §7 lists the lists where the last save wins on purpose. Requirements is not one of them.

#### A-26. The reason a publish was refused disappears
- **What happens:** You remove a question that a Screening rule uses and press Publish without saving first. The dialog closes, the page says "Draft has unpublished changes", and no reason is shown. Pressing Publish again shows a message, but it does not say which rule.
- **Where:** `web/app/actions/forms.ts:55`, `web/components/dashboard/jobs/form-builder/form-builder.tsx:213`, `co/jobs/[jobSlug]/form/page.tsx:32`, `api/forms/forms.service.ts:88`
- **Evidence:** Traced. The save inside Publish refreshes the page, the builder's `key` changes, and the error belonged to the old builder. This is the normal path, so expect it most times this refusal occurs.
- **Change:** Show every publish failure as a toast, using the text of the `errors` list, which names the rule. A toast survives because it lives outside the builder.
- **Effort and cost:** S, web only.
- **Doc:** `next-docs/guides/server-actions.md` ("A single response carries data and UI"). Pattern to copy: `web/components/dashboard/jobs/job-status-actions.tsx:33`.

#### A-27. A failed call replaces the page, or says nothing
- **What happens:** When the browser is offline for a moment or the API cannot be reached, saving a form, changing a Member's role, signing out or "Check again" replaces the whole page with Next.js's error page. The sign-in, sign-up, forgot and reset forms, "Save changes" on a Job, "Create job", "Add member" and "Create company" just stop spinning and say nothing.
- **Where:** Page replaced: `web/components/dashboard/jobs/form-builder/form-builder.tsx:168`, `web/components/dashboard/members/member-actions.tsx:66`, `web/components/dashboard/nav-user.tsx:67`, `web/components/onboarding/onboarding-choice.tsx:135`. Silent: `web/components/auth/sign-in-form.tsx:31`, `web/components/auth/sign-up-form.tsx:31`, `web/components/auth/forgot-password-form.tsx:43`, `web/components/auth/reset-password-form.tsx:32`, `web/components/dashboard/jobs/job-details-form.tsx:38`, `web/components/dashboard/jobs/new-job-dialog.tsx:53`, `web/components/dashboard/members/add-member-dialog.tsx:55`, `web/components/dashboard/add-company-wizard.tsx:74`, `web/components/onboarding/onboarding-choice.tsx:87`
- **Evidence:** Traced for every place. The page being replaced was reproduced with the installed React in a small component. The list is complete: every other caller already catches this.
- **Change:** The `try`/`catch` that `job-status-actions.tsx` already uses. **`unstable_rethrow(error)` must come first in each `catch`:** sign-in, sign-up, sign-out and creating a company succeed through a redirect, which arrives as a thrown error. The auth and onboarding pages have no toasts, so they need a message in the form.
- **Effort and cost:** M by number of files, small in each. Do it with A-21 (`error.tsx`), which covers failed reads; neither replaces the other.
- **Doc:** `next-docs/getting-started/error-handling.md:376`, `next-docs/api-reference/functions/unstable_rethrow.md`

#### A-28. Some valid CVs are refused and deleted
- **What happens:** Two kinds of good file are answered with "That file isn't really a PDF or DOCX" and deleted, every time the applicant tries:
  - a PDF with a blank line or spaces before `%PDF`;
  - a DOCX whose list of contents falls across the first 64 KB, which is all the API looks at. LibreOffice can write such files. The code comment says Word writes that list first, which was not tested.
- **Where:** `api/storage/file-sniff.ts:13`, `api/storage/file-sniff.ts:20`, `api/applications/applications.service.ts:430`, `api/applications/applications.service.ts:401`
- **Evidence:** Measured with the installed `file-type`, `unpdf` and real LibreOffice files. Our own CV reader reads these PDFs without trouble. Rare: the DOCX has to hit a window of about 380 bytes. How many real CVs start with a blank line is unknown.
- **Change:** When nothing is recognised, look for `%PDF-` after leading whitespace, and accept only a PDF from that second look, because the same function checks logos. When the answer is a plain zip **and that slot allows a DOCX**, read the whole file once and look again. Without that limit, a zip labelled as a video could pull 100 MB into memory.
- **Effort and cost:** S. At most 20 MB in memory for one such request, 5 MB for a CV.
- **Doc:** `apps/api/node_modules/file-type/readme.md`

#### A-29. A CV that could not be read once is never read again
- **What happens:** The PDF or Word reader (about 430 KB for PDFs) is downloaded when the applicant picks a CV. If the connection drops, or it takes over 15 seconds, the text is marked `failed`. "Try again" repeats only the upload. The Application is saved with a good file but "CV could not be read", no Requirement check and no match score, and Re-check skips it for good.
- **Where:** `web/lib/cv-reader.ts:59`, `web/components/apply/upload-control.tsx:173`, `web/components/apply/use-cv-autofill.ts:163`, `api/recheck/recheck.repository.ts:66`
- **Evidence:** Traced through every step, and the recovery was Measured in Chrome: a later `import()` does succeed after a failed one. The most likely of the CV problems. To see how often it happens: `SELECT status, count(*) FROM cv_texts GROUP BY 1` in production gives the upper limit.
- **Change:** Keep the picked file, and when the read failed because of the download or the time limit, read it once more at "Try again" and at Send, inside the existing 5 second wait. Do not repeat a read that failed because the file is broken.
- **Effort and cost:** S, web only.
- **Doc:** `docs/adr/0006-cv-text-extracted-in-the-browser.md`, `apps/web/node_modules/unpdf/README.md`

#### A-30. Sending an application again says the CV failed
- **What happens:** The application is saved but the reply is lost. The page says "Check your connection and try again". The second try says the CV could not be attached and must be uploaded again, and only the third says "You've already applied for this job." Each extra file costs one more round, and only 5 submits are allowed in 10 minutes.
- **Where:** `api/applications/applications.service.ts:374`, `api/applications/applications.repository.ts:204`, `web/components/apply/apply-form.tsx:276`
- **Evidence:** Traced, with the lookup replayed in SQL. Nothing is lost, but the applicant may believe they failed to apply.
- **Change:** When a file is not found, check whether this Job already has an Application with that email holding all of these files. If so, answer "We already have your application", not a plain success, because the applicant may have edited an answer in between.
- **Effort and cost:** S. One extra read of 0.12 ms, only when something already went wrong.
- **Doc:** `docs/db-schema.md` §7 and §9 (the submit-time file check)

#### A-31. Publishing a form traps applicants who are filling it in
- **What happens:** Answers are checked against the newest form, not the one the applicant was shown. Most changes are harmless or can be fixed on the page. Three are a dead end where only a reload helps, and that loses every answer and file: a new required question, a required question that was removed after they answered it, and the CV changing between "off" and "required".
- **Where:** `api/applications/applications.service.ts:182`, `api/applications/applications.repository.ts:144`, `web/components/apply/apply-form.tsx:287`
- **Evidence:** Measured for the question changes with the real `parseAnswers`, Traced for the CV. With 100 Applications a month and 15 minutes per form, about a 3% chance per publish that someone is caught.
- **Change:** Three options:
  1. **Load the new form and keep the answers by question key (recommended).** It leaves the written rule alone and removes the dead ends. Not prototyped.
  2. Accept the version the applicant was shown. It breaks the rule in `docs/db-schema.md:748`, and Screening rules are only valid for the newest form: a rule that accepts only a new option would reject someone who was shown the old ones.
  3. Only a clearer message. Smallest, but the answers are still lost.
- **Effort and cost:** M for option 1, L for option 2, S for option 3.
- **Doc:** `docs/db-schema.md` §7; `docs/adr/0005-screening-rules-on-the-job.md` (question keys stay the same across versions)

#### A-32. A queue that fails to connect at startup never recovers
- **What happens:** If Postgres cannot be reached at the moment an API instance starts, BullMQ keeps that first error for good. After Postgres is back, that instance still cannot queue a job, and its workers process nothing. Re-check then fails or never runs, and with Layer 3 on, new Applications stay on "Scoring…".
- **Where:** `api/recheck/recheck.module.ts:39`, `api/embedding-match/match-scoring.queue.ts:39`, `api/health/health.controller.ts:26`; the cause is `waitUntilReady` in `apps/api/node_modules/bullmq/dist/esm/postgres/postgres-connection.js:150`
- **Evidence:** Measured with the installed BullMQ and a port that was closed, then opened: the old queue and worker stayed broken and new ones worked at once. Rare, but scaling to zero means many starts. The health check only sees its own connection, so it can miss this.
- **Change:** At startup, wait for both queues and both workers to be ready, so a failed connection stops the boot and Cloud Run starts a new instance.
- **Effort and cost:** S. The API will not start while the queue's database is down. The startup probe already works that way.
- **Doc:** `apps/api/node_modules/bullmq/dist/esm/classes/queue-base.d.ts:40`, `apps/api/node_modules/bullmq/dist/esm/classes/worker.d.ts:189`, `docs/adr/0007-background-work-on-bullmq-over-postgres.md`

#### A-33. The password reset email is sent after the reply
- **What happens:** "Forgot password" answers first, then looks up the account and sends the email. Cloud Run gives the API no CPU between requests, so on a quiet site the email can arrive late or never, while the page says it was sent. Same cause as A-01, but here the person is locked out.
- **Where:** `api/auth/password-reset.controller.ts:27`, `api/auth/password-recovery.service.ts:25`, `api/main.ts`
- **Evidence:** **Unproven** on Cloud Run. The order of the steps is Measured: the answer took 0.1 ms and the email finished 154 ms later with a fast mail server, 3.7 s with a slow one. **The test that settles it:** leave the deployed site idle until it has scaled to zero, ask for one reset, open nothing else, and compare the request's time with the email's arrival. Repeat about five times.
- **Change:** Two options:
  1. Hold the reply for a fixed 3 seconds for every address. It does not reveal who has an account: 609.6 ms against 608.9 ms in 80 tries with a 600 ms wait. A mail server slower than that is still exposed.
  2. Instance-based billing. It is the real fix, also settles A-01, and can still scale to zero. I did not check what it costs.
- **Effort and cost:** S for option 1: a 3 second spinner and 3 billed seconds per reset. Do not wait for the email itself, because the time would show which addresses have an account.
- **Doc:** https://docs.cloud.google.com/run/docs/configuring/billing-settings, https://docs.cloud.google.com/run/docs/tips/general

#### A-34. A silent mail server holds sign-up for 90 seconds
- **What happens:** If the mail server accepts the connection and then says nothing, every new user watches a spinner for a minute and a half. The account already exists by then, so someone who reloads and tries again is told the email is taken. Signing in does work.
- **Where:** `api/app.module.ts:55`, `api/auth/credentials.service.ts:25`, `api/auth/email-verification.mailer.ts:41`
- **Evidence:** Measured three times with the installed mailer and a silent local server: 91.1 s, 92.3 s and 92.7 s, three attempts each.
- **Change:** Two settings together. `timeouts` on `SmtpTransport` (about 3 s to connect, greet and per command, 10 s for the message) makes the library's own retries useful. `signal: AbortSignal.timeout(10_000)` on the send limits the total. Add the signal to the reset mailer too.
- **Effort and cost:** S. A server that needs over 10 s loses that email; the dashboard reminder offers a new one. Too short a limit for the message itself can send it twice.
- **Doc:** `apps/api/node_modules/@nestjs/mail/dist/interfaces/smtp-transport-options.interface.d.ts:45`, `apps/api/node_modules/@nestjs/mail/dist/interfaces/mail-send.interface.d.ts:8`

#### A-35. A silent bucket holds a submit with no limit
- **What happens:** The storage client has no time limit. If the bucket accepts a connection and does not answer, the applicant sees a spinner until something outside the app gives up. Logo uploads wait the same way. Nothing is lost.
- **Where:** `api/storage/storage.service.ts:35`
- **Evidence:** Measured with the installed client: still waiting after 60 s today. With limits it failed after 15.1 s, having tried three times.
- **Change:** `requestHandler: { connectionTimeout: 3000, requestTimeout: 10_000, socketTimeout: 5000, throwOnRequestTimeout: true }`. `socketTimeout` is needed because `requestTimeout` stops counting once the headers arrive. Without `throwOnRequestTimeout` the client only logs a warning.
- **Effort and cost:** S. I chose 10 s for `requestTimeout`, not the tested 5 s, so a 900 KB logo has time on a slow link; the worst case is then about 30 s (three attempts; calculated, not run).
- **Doc:** `node_modules/.pnpm/@smithy+types@4.21.0/node_modules/@smithy/types/dist-types/http/httpHandlerInitialization.d.ts:28`

#### A-36. One script can take uncached public pages down for everyone
- **What happens:** The API counts all public page reads as one visitor, 100 a minute per route. A crawler that tries about 100 made-up addresses uses that up, and for the next 60 seconds every company's public page that is not cached shows an error.
- **Where:** `web/lib/public-jobs.ts:56`, `web/lib/public-jobs.ts:92`, `web/lib/public-jobs.ts:129`, `api/common/trusted-client-throttler.guard.ts:40`, `api/app.module.ts:62`
- **Evidence:** Measured with the real guard and with a test app: a real page of another company was refused after 100 made-up ones. Cached pages survived, unless a wide refresh (A-47) happened during the block; then they failed too. Normal traffic will not reach the limit. The limits audit noted the shared count as O3 and left it until 429s appear in the logs.
- **Change:** A much higher `@Throttle` on the three public GET handlers. Submits and uploads keep their limits per visitor.
- **Effort and cost:** S. It raises the bar but does not remove the problem: a bigger script still gets there, and more made-up lookups reach Postgres (1 to 4 small reads each). A limit per visitor would have to sit in Vercel's firewall. Do A-47 first.
- **Doc:** `apps/api/node_modules/@nestjs/throttler/README.md`; `.scratch/limits-audit/02-apply-uploads-storage.md:33`

#### A-37. A note is saved twice, or its text is lost
- **What happens:** Two problems in one box:
  - The note is saved but the reply is lost. The box says to try again, and pressing it saves a second copy. Notes cannot be deleted.
  - A note fails after you started typing the next one. Its text is gone; only a toast says it was not added.
- **Where:** `web/components/dashboard/candidates/candidate-activity.tsx:51`, `api/pipeline/pipeline.repository.ts:528`, `shared/applications.ts:63`
- **Evidence:** Traced, and two identical inserts gave two rows.
- **Change:** One fix for both: keep a failed note as its own item with "Try again", and give each note an id made in the browser, which the retry reuses. The API returns the saved note when the id exists for the same company, Application, author **and text**. Putting the failed text back above the new one, as first proposed, would undo the duplicate fix.
- **Effort and cost:** M. No schema change, because `notes.id` is already the primary key.
- **Doc:** `docs/db-schema.md` §7 (one event per change, in the same transaction)

#### A-38. "Create" again after a lost reply makes a second company or Job
- **What happens:** The company or Job is created but the reply is lost. The form says nothing (A-27), so the person presses again and gets a second one with a slightly different address. The app cannot delete either. An owner cannot leave the extra company; an extra Job stays a draft.
- **Where:** `api/companies/companies.service.ts:33`, `api/jobs/jobs.service.ts:248`, `web/components/dashboard/add-company-wizard.tsx:74`, `web/components/onboarding/onboarding-choice.tsx:87`, `web/components/dashboard/jobs/new-job-dialog.tsx:53`
- **Evidence:** Measured for the API (calling create twice gave two), Traced for the forms. Very rare for companies.
- **Change:** With A-27's `catch`, say "This may have worked. Reload the page and check before you try again." The list on screen can be old, so "check your list" is not enough. An id made in the browser would close it fully, but is more work than this deserves now.
- **Effort and cost:** S, on top of A-27.
- **Doc:** `next-docs/api-reference/functions/unstable_rethrow.md`

#### A-39. A refused save throws away unsaved Screening rules
- **What happens:** A colleague publishes a form without a question your unsaved rule uses. Your save is refused, the toast says "Fix the rules marked above", and all your unsaved rules are gone with nothing marked.
- **Where:** `co/jobs/[jobSlug]/settings/page.tsx:62`, `web/app/actions/jobs.ts:255`, `web/components/dashboard/jobs/settings/screening-rules-editor.tsx:73`
- **Evidence:** Traced, and the React step was reproduced in Chrome. It needs two people or two tabs.
- **Change:** Remove `key={published.version}`. The editor already handles a question that no longer exists.
- **Effort and cost:** S. The key was a decision, written in `.claude/rules/web.md:102`, so change that line in the same commit.
- **Doc:** `.claude/rules/web.md:102`

#### A-40. A refused file drop still sends the hidden file
- **What happens:** An applicant has uploaded a file for a question, then drops two files at once. The page says "Add one file at a time" and removes the uploaded file from view, but its id stays in the form. The company receives a file the applicant thinks is gone.
- **Where:** `web/components/apply/upload-control.tsx:247`
- **Evidence:** Traced. Drag and drop on file questions only, not the CV step.
- **Change:** Delete `setUpload(null)` and `onPick?.(null)` from `onReject`, so the good file stays and only the message shows.
- **Effort and cost:** S, two lines.
- **Doc:** no library is involved. It follows how `send` and `remove` in the same file keep the page and the form in step.

#### A-41. A Re-check while the embedder is down wipes match scores
- **What happens:** After a Requirements edit, a Re-check with the embedder down replaces every earlier score with "not scored" and says "Re-check finished". If the embedder hangs, each Candidate waits 60 seconds, about 100 minutes for 100, and every other company's Re-check waits behind it.
- **Where:** `api/recheck/recheck.service.ts:179`, `api/embedding-match/embedding-match.service.ts:93`, `api/embedding/ollama-embedder.ts:39`
- **Evidence:** Measured on the real services with fake storage: 60 of 60 scores lost. **Only with Layer 3 on; it is off in production.** Running it again later brings the scores back.
- **Change:** Never overwrite a `scored` row with a failure. Stop scoring after the first failure on the Requirements, or after three CVs in a row. Finish the keyword check for everyone, then fail the run, so BullMQ retries it and the page shows its existing "Re-check stopped early".
- **Effort and cost:** M. `.claude/rules/api.md:67` and a spec describe today's ending as intended, so both change.
- **Doc:** `docs/adr/0008-embeddings-behind-an-embedder-interface-and-stored-as-real-arrays.md`, `.claude/rules/api.md:67`

#### A-42. A failed color request takes down the whole apply page
- **What happens:** Every public page asks for the company's branding separately, only for the background color. If only that request fails, the Job page is replaced by an error page, although the Job itself loaded.
- **Where:** `web/app/(public)/[companySlug]/layout.tsx:29`, `web/lib/public-jobs.ts:124`
- **Evidence:** Measured in a test app. The page still answers status 200, so monitoring by status would miss it. Rare by itself, but A-36 can cause it.
- **Change:** Catch the error around that one call, log it, and show the page without the color.
- **Effort and cost:** S.
- **Doc:** `next-docs/api-reference/directives/use-cache.md:238` ("Thrown errors")

#### A-43. A lost reply to open, close or publish leaves the public page old
- **What happens:** A Job is closed but the reply is lost. The public page is only refreshed after a good reply, and trying again gets "Only open jobs can be closed", which refreshes nothing. Applicants can fill in a form for a closed Job.
- **Where:** `web/app/actions/jobs.ts:112`, `web/app/actions/forms.ts:75`
- **Evidence:** Traced. Small today, because the next sign-in by anyone clears the page by accident (A-47). **Once A-47 is fixed it lasts an hour or more, so do both together.**
- **Change:** Refresh the public tags on every outcome except a clear refusal (400, 401, 403, 404, 429). Leaving out 404 and 429 matters: otherwise someone could clear another company's page by calling the action with its address.
- **Effort and cost:** S.
- **Doc:** `next-docs/api-reference/functions/updateTag.md`

#### A-44. Half an emoji in a CV makes every submit fail
- **What happens:** Some PDFs give the reader only one half of an emoji. If it lands in a job title, company or location that the form asks about, Postgres refuses the whole submit, on every try with that CV.
- **Where:** `shared/cv-text.ts:43`, `api/applications/applications.repository.ts:301`
- **Evidence:** Measured from a made-up PDF to the Postgres error `22P02`. Very rare: it needs an unusual font and an unlucky spot. That applicant is then fully blocked.
- **Change:** One line in `normalizeCvText`: `.replace(/\p{Surrogate}/gu, '\ufffd')`. Whole emoji survive.
- **Effort and cost:** S.
- **Doc:** `docs/adr/0006-cv-text-extracted-in-the-browser.md:14` (the CV text must never reject an Application); https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Regular_expressions/Unicode_character_class_escape (from memory, not opened this session)

#### A-45. Removing and uploading a logo at once loses it
- **What happens:** One admin removes the logo while another uploads one. The new file can be deleted while the company still says it has a logo, so pages show initials until someone uploads again.
- **Where:** `api/companies/companies.service.ts:70`, `api/companies/companies.service.ts:90`
- **Evidence:** Measured with the real service and fake storage. Very rare: both have to land within one request's time.
- **Change:** Stop deleting the file. The next upload overwrites it anyway.
- **Effort and cost:** S. A removed logo stays readable at its old address until then. ADR-0009 already accepts that for a failed delete, but its text, `docs/db-schema.md` §9, `api.md` and three specs change.
- **Doc:** `docs/adr/0009-uploaded-logos-live-in-a-public-bucket-written-only-by-the-api.md:18`

#### A-46. Publishing while someone saves Screening rules can break a rule
- **What happens:** If a form is published and Screening rules are saved within the same few milliseconds, both checks pass and a rule can point at something the new form no longer has. If the question is gone, the rule silently stops working. If all of its accepted options are gone, it rejects everyone who answers.
- **Where:** `api/forms/forms.service.ts:80`, `api/jobs/jobs.service.ts:182`, `shared/screening-rules.ts:266`
- **Evidence:** Measured by interleaving the real services. Close to never at any size, but silent when it happens.
- **Change:** Do each check and write in one transaction that first locks the Job row and then reads again. Use `forNoKeyUpdate()`: `forUpdate()` held up an applicant's submit for the full 2.1 s of the test, `forNoKeyUpdate()` for 1.3 ms. Lock the draft row too.
- **Effort and cost:** M. It changes a written decision in `docs/db-schema.md:738`. Build it after A-22, which closes part of the same gap.
- **Doc:** `.claude/skills/prisma-8/references/queries-postgres.md:822`

### Speed and cost

The API is billed per request, and each request can wake a cold server, so these count requests. For everyday use, A-48 and A-49 save the most for the least work.

#### A-47. One sign-in clears every company's cached public pages
- **What happens:** `revalidatePath('/', 'layout')` is meant to refresh the signed-in pages, but `/` is above every page, public ones included. One sign-in, sign-out, draft save or Member change at any company makes every company's cached careers and apply pages ask the API again. The one-hour cache lasts until anyone does anything, and it gets worse with every customer.
- **Where:** 18 places: `web/app/actions/auth.ts:38` (also 58, 66), `web/app/actions/companies.ts:60` (also 84, 161), `web/app/actions/email-verification.ts:35` (also 53), `web/app/actions/forms.ts:55` (also 84), `web/app/actions/jobs.ts:71` (also 94, 121), `web/app/actions/members.ts:56` (also 83, 101), `web/app/actions/password-reset.ts:76`, `web/app/auth/oidc/[provider]/callback/route.ts:31`
- **Evidence:** Measured in a production build of a small Next.js app. After each wide refresh, every public page asked the API again; after the narrow one, none did. The dashboard, sign-in and landing pages still showed the right person after signing in, switching and signing out. **Not checked:** Vercel's own cache. On a preview deployment, open a public page twice, sign in elsewhere, open it again and look for new `/api/public/` requests.
- **Change:** `revalidatePath('/(dashboard)', 'layout')` in all 18 places. Every action that changes a public page already refreshes that page by its own tag.
- **Effort and cost:** S. Update `.claude/rules/web.md:34`, which tells people to write the wide form. It relies on Next.js clearing the browser's whole cache on any `revalidatePath`, which its docs call temporary, so check `/` and `/onboarding` after each upgrade. Do A-43 with it.
- **Doc:** `next-docs/api-reference/functions/revalidatePath.md:17` and `next-docs/api-reference/functions/revalidatePath.md:219`

#### A-48. Opening a candidate sends two requests it does not need
- **What happens:** Opening a candidate from the board or table asks for the company list and the Job, waits, and then asks for the candidate. The candidate's own answer is built from a Job and a membership the API already has in hand.
- **Where:** `co/jobs/[jobSlug]/candidates/[applicationId]/page.tsx:25`, `web/components/dashboard/candidates/candidate-detail.tsx:43`, `api/pipeline/pipeline.service.ts:244`
- **Evidence:** Measured in a test app: 4 requests now, 2 after. It also removes one wait and 7 of 22 statements. A Member who reads 100 Applications sends up to 200 fewer.
- **Change:** Return the Stages, the rating Criteria and the viewer's role with the candidate, the way `viewerId` already is.
- **Effort and cost:** S. No saving on a full page load or after a save.
- **Doc:** `next-docs/api-reference/directives/use-cache-private.md`

#### A-49. Back to the overview sends one request too many
- **What happens:** Pressing Back from a candidate reloads the whole dashboard, sidebar included: 3 requests. It also empties the browser's saved copies of other pages, so the next click costs more too.
- **Where:** `web/components/dashboard/overview/refresh-when-shown-again.tsx:20`
- **Evidence:** Measured in a test app: 3 now, 2 after. The next click on Members cost 2 requests before and 0 after.
- **Change:** `router.replace(<the exact current address>, { scroll: false })` instead of `router.refresh()`.
- **Effort and cost:** S, one line and its comment. It relies on behaviour found in Next.js's source, not in its docs, so check it after each upgrade and note it in `.claude/rules/web.md`.
- **Doc:** `next-docs/api-reference/functions/use-router.md:55`; the behaviour itself: `apps/web/node_modules/next/dist/client/components/render-tree.js:245`

#### A-50. The company list is asked for on page clicks that hardly use it
- **What happens:** Each company page first asks for the full company list, mostly for the viewer's role, then for its own data. The overview and "Show all" pay this on every click; Jobs, Job pages and Members on the first visit in 5 minutes.
- **Where:** `web/components/dashboard/company-page.tsx:40`, `web/components/dashboard/jobs/job-page.tsx:43`, `co/new-applications/page.tsx:13`, `co/members/page.tsx:29`
- **Evidence:** Measured in a test app: 2 requests per click on the overview and "Show all", 1 after.
- **Change:** In this order: "Show all" (web only, it needs nothing from the list), then the overview (return the company and the role with it). Jobs, Members and Job pages save less.
- **Effort and cost:** S for "Show all", M for the overview, where the heading and the branding card would then wait for the overview's answer.
- **Doc:** `next-docs/api-reference/directives/use-cache-private.md`

#### A-51. "Seen" is sent again for candidates already seen
- **What happens:** Every time a candidate is shown, the browser tells the API it was seen, also when this Member has seen it before. Reopening one within 5 minutes needs no other request, so this is the only one.
- **Where:** `web/components/dashboard/candidates/mark-seen.tsx:22`, `web/components/dashboard/candidates/candidate-detail.tsx:61`, `api/pipeline/pipeline.service.ts:324`
- **Evidence:** Measured in a test app. The repeat changes nothing in the database.
- **Change:** Return `unseen` with the candidate: no view row for this Member, and submitted after their "seen" date. Remember in the tab which ids were already sent. **Do not reuse the overview's New rule:** it also looks at whether the Job is open, so candidates you have read would show as New again when a Job reopens.
- **Effort and cost:** S. One index lookup per candidate opened. With A-48, reopening a seen candidate from the server goes from 4 requests to 1.
- **Doc:** `next-docs/guides/preserving-ui-state.md` (Effects run again when a page is shown again)

#### A-52. The dashboard asks for the user and the companies separately
- **What happens:** Every full load, and every save that refreshes the page, sends `/users/me` and `/companies` together. The API already has the user in hand when it answers the second.
- **Where:** `web/app/(dashboard)/layout.tsx:63`, `web/lib/dal.ts:40`, `web/lib/dal.ts:96`, `api/companies/companies.controller.ts:16`
- **Evidence:** Measured in a test app: one request fewer per full load and per such save. Clicks inside the dashboard save nothing, and the two run side by side, so nobody waits less.
- **Change:** One answer with both, read by one shared function that returns `null` when signed out, with the redirects outside it. Otherwise the landing page would send visitors to sign in.
- **Effort and cost:** S to M. A failure in the company query would then also break the landing page's button, unless `/users/me` stays for it.
- **Doc:** `next-docs/api-reference/directives/use-cache-private.md`

#### A-53. Opening a file loads the whole candidate first
- **What happens:** The preview tab asks for the full candidate (12 statements) only for the file's name and the candidate's name, then asks for the link.
- **Where:** `web/app/(viewer)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/files/[fileId]/page.tsx:44`, `web/components/dashboard/candidates/file-viewers.tsx:43`, `api/pipeline/pipeline.service.ts:292`
- **Evidence:** Traced for the 2 requests, Measured for the 12 + 4 statements.
- **Change:** Let the link request also return the names, type, size and duration, and draw the header from it. Keep it in the browser: a link written into the page could be expired when the page is restored.
- **Effort and cost:** M. "Not found" and files that cannot be previewed need their own handling, or those pages lose their Download button.
- **Doc:** `.claude/rules/web.md` (a signed link is never rendered into a page)

#### A-54. Settings asks for a Re-check status it already knows
- **What happens:** Opening Settings on a Job that never had Requirements asks how many Candidates need a Re-check. The answer is always 0.
- **Where:** `web/components/dashboard/jobs/settings/recheck-control.tsx:75`
- **Evidence:** Traced. One request per visit, only for Jobs without Requirements.
- **Change:** When the version is 0, start with `{ state: 'idle', lastRun: null, count: 0 }` and skip the read. Test the version, not an empty list: an emptied list can still have a count.
- **Effort and cost:** S, about five lines.
- **Doc:** no library is involved; suggested earlier in `.scratch/limits-audit/04-overview-background.md`

#### A-55. Confirming an email address takes 3 requests, not 1
- **What happens:** The page asks who is signed in, twice, only to choose what to show if the link fails.
- **Where:** `web/app/(auth)/verify-email/page.tsx:30`, `web/app/actions/email-verification.ts:35`
- **Evidence:** Measured in a test app. About once per account, so the smallest saving here.
- **Change:** Check for the session cookie instead. Someone with an old cookie and a bad link sees "Send a new link", and pressing it already offers to sign in.
- **Effort and cost:** S. Update `.claude/rules/web.md:33`.
- **Doc:** `next-docs/api-reference/functions/revalidatePath.md`

## 3. Since the last run

This is the first full run, so there is no earlier measurement to compare with. Against the ledger:

| Entry | Now |
|---|---|
| A-01 Re-check may stall without CPU | Still open and unproven. A-33 has the same cause |
| A-02 index for Re-check chunks | **Move to rejected.** I had suggested `applications (job_id, id)`. It was tried: the first chunk reads as much as before (1,799 buffers with 312 Applications), later chunks a little less, and the queries take 0.1 to 1.6 ms |
| A-03 board markers grow with the company | Still there: 16,523 index entries per board, 7 ms in the database in all. Under today's bar it would be left alone, so I suggest declining it |
| A-05 unsubmitted uploads pile up | Still open. A-30 and A-28 add a few more. 20,900 such rows did not slow a submit |
| A-06 unused `GET .../recheck` | Still open, still not called |
| A-20 "Mark all as seen" hides late arrivals | Still open. Both reviewers found that "the time the list was read" leaves a gap, because `submitted_at` is the start of the submit. Store a time a few seconds earlier |
| A-21 no `error.tsx` | Still open, and it makes A-36 and A-42 worse. Do it with A-27 |

## 4. Checked and left alone

- **The startup probe may make every cold start take about 10 seconds.** `docs/deploy.md` says to check every 10 s, and the first check always comes too early. An unproven wait is outside the bar, but it takes a minute to settle: see question 3.
- **A crafted CV text can block the API for about a second** (`shared/cv-contacts.ts:120`). Only an attacker sends one, at most 5 per 10 minutes per address, so it fits no rule. The fix is one line, tested on 300,000 random texts, so take it if someone edits that file: put `(?<![.,;:!?)\]>])` in front of the pattern.
- **`GET /companies` reading all 200 membership rows.** I first flagged this as growing with the platform. That was wrong: with 5,000 more companies Postgres uses an index and reads 1 row.
- **Board reads at 312 Applications per Job:** 66 ms and 164 KB. Fine at 100; matters in the thousands (A-11).
- **Adding a note reloads the board**, which shows no notes. No small fix was found that keeps the sheet correct.
- **The unseen count for someone who never uses "Mark all as seen":** 7 ms with 6,001 viewed. Matters at tens of thousands in one company.
- **Statements one after another** in the Job, public Job and overview routes: one or two short round trips each.
- **Rating Criteria, Screening rules and Highlighted questions: the last save wins.** A written decision (`docs/db-schema.md` §7).
- **Two sign-ups with one email at the same moment:** one gets a general error instead of "already exists". No data is harmed.
- **No shutdown hooks:** no case was found where they change the outcome. Part of A-01.
- **Database connections that die while the instance is frozen:** tested, the next request works, after 5 s at worst.
- **No time limit in `apiFetch`:** a limit could cut off a cold start, so it needs A-21 first.
- **Forms over 100 KB cannot be saved:** that takes about 26 lists of 50 options.
- **Saving three Settings sections at once** sends about 15 requests. Rare, and one route per section was a decision.
- **The CV reader freezing the page on a stuck PDF:** known, and noted in `cv-reader.ts`.
- **Old Requirement vectors are never deleted:** at most 10 for each scored version, and edits stop at 100 Applications.

## 5. Questions for the owner

1. **A-31: what should happen to someone filling in a form when you publish a new one?** I recommend loading the new form and keeping their answers. It keeps your rule that the newest form counts.
2. **A-33 and A-01: would you pay for instance-based billing?** It fixes both and needs no code. If not, take the 3 second wait for A-33. Run the reset test first, because both are still unproven.
3. **Can you look at one graph?** In the Cloud Run console, open the service's Metrics tab and read "Container startup latency". About 10 s means the probe costs every first visitor several seconds; then set period 2 s, timeout 2 s and threshold 60 there and in `docs/deploy.md`. About 3 s means there is nothing to do.
4. **A-36: has the API logged any 429s on `/api/public/`?** If so, move it to the front.

## How this run was done, and its slips

- 18 reviews, 1 pass across units and 10 checkers. The usage limit stopped the checkers once; they continued from where they were. No claim was rejected outright, but most proposed changes were corrected. 39 merged claims became these 34 findings: 1 closed A-02, 2 are in section 4, and 2 pairs were merged (A-28, A-37).
- One reviewer sent one read-only query to the dev database `hiring` by mistake. It returned no rows and changed nothing.
- Two reviewers loaded the built API in a test script, which may have read `apps/api/.env` into that process. They report that no value was printed or used. I have not confirmed that myself.
- `ANALYZE` in rolled-back tests left the row estimates of `farraza_scale` about 0.4% low. I ran a plain `ANALYZE` afterwards, and they are right again.
