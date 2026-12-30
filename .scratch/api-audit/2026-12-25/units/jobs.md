# jobs

Read at 9b6fb48. SQL replays ran on `farraza_scale` inside `BEGIN; ... ROLLBACK;` (nothing left behind). Browser behaviour was traced through the installed Next.js, React Hook Form and Prisma code, not run in a browser.

## Flows

Every API request starts with 2 statements: session with user, then company with membership. The counts below include them. Page counts are for a full load of the page's own reads, `GET /users/me` included; an action that calls `revalidatePath` renders the current page again in the same response, so its reads are added after the "+".

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Jobs list | 3 (`/users/me`, `/companies`, `/jobs`) | `/jobs`: 3 | none | `jobs/page.tsx:44`, `lib/dal.ts:192`. 40 Jobs is 86 KB; known (A-18) |
| Job overview tab | 3 when open, 4 when draft or closed (the header reads `/form`) | `/jobs/:slug`: 5; `/form`: 5 | none | `job-page.tsx:43`, `[jobSlug]/layout.tsx:57`. Layout and page share one `getJob` per render |
| Application form tab | 4 | `/form`: 5 (draft and published read in parallel, `forms.service.ts:22`) | none | `form/page.tsx:28` |
| Settings tab | 5 (the four above and `/recheck/status`) | as above | none | `settings/page.tsx:41`; `/form` starts after `/jobs/:slug` |
| `createJob` | 1 + 3 | 2 + slug check + insert Job + insert 6 stages (one transaction) | none | `actions/jobs.ts:52`, `jobs.repository.ts:37`. A slug race is a 409 |
| `updateJob` | 1 + 3 or 4 | 4: job lookup, unconditional update | 2 `updateTag` | `actions/jobs.ts:77`, `jobs.repository.ts:117` |
| `openJob` / `closeJob` | 1 + 3 or 4 | open 5, close 4; the update is conditional on status | 2 `updateTag` | `actions/jobs.ts:112`, `jobs.repository.ts:167`, `:176` |
| `saveFormDraft` | 1 + 4 | 5 with a draft, 6 without | none | `actions/forms.ts:33`, `forms.service.ts:29` |
| `publishForm` with unsaved changes | 2 + 4 | save 5 or 6, publish 6 | 1 `updateTag` | `actions/forms.ts:63`, `forms.service.ts:77` |
| `saveScreeningRules` | 1 + 4 | 5 | none | `actions/jobs.ts:237`, `jobs.service.ts:173` |
| `saveRatingCriteria` | 1 + 4 | 4 | none | `actions/jobs.ts:186` |
| `saveRequirements` | 1 + 4, then 1 (`/recheck/status`, the control is keyed on the version) | 6: job, latest version, up to 100 ids, insert | none | `actions/jobs.ts:289`, `jobs.service.ts:213` |
| `saveHighlightedQuestions` | 1 + the Candidates page | 5 | none | `actions/jobs.ts:140` |

No background job belongs to this unit.

## Candidates

### Saving or publishing from an out-of-date form builder silently replaces or publishes a colleague's draft
- Where: `apps/api/src/forms/forms.service.ts:46-56` (save) and `:81-97` (publish), `apps/api/src/forms/forms.repository.ts:44-59`, `packages/shared/src/jobs.ts:33` (the body carries no version), `apps/web/app/actions/forms.ts:44-47` and `:75`, `apps/web/components/dashboard/jobs/form-builder/form-builder.tsx:170` and `:195-201`, `apps/web/lib/dal.ts:248`
- Claim: When two people (or two tabs) have the same Job's form open, the second "Save draft" replaces the whole question list with what that page loaded plus its own edits, so the first person's new questions are gone with no warning and no copy. Pressing "Publish" on a page with no edits of its own publishes whatever draft the server now holds, so a colleague's unfinished questions can go live to applicants.
- Evidence: Measured for the write, Traced for the rest.
  - Replayed the repository's update twice on one draft: A saved 3 questions, B then saved a list based on the original 1. Both returned a row (`UPDATE 1`), and the draft ended with B's 1 question. The only condition is `published_at IS NULL`, which both meet; `updateFirst` keeps that condition in its `UPDATE`, so a publish in between is caught but another save is not.
  - Steps to overwrite: B opens the form tab; A adds questions and saves; B changes a label and saves. The API reads the current draft only for its id (`forms.service.ts:46-49`), and the draft row is updated in place, so no earlier copy exists on the server.
  - The page does not have to stay open. `getJobForm` is `'use cache: private'` with no `cacheLife`, so the browser may show it again for up to 5 minutes without asking the server (`apps/web/node_modules/next/dist/docs/app/api-reference/functions/cacheLife.md`, "`stale`"): leaving the tab and coming back can show the old draft.
  - Steps to publish unseen work: with a draft on the server and no local edits, `publish()` sends `content = null`, and `FormsService.publish` publishes the row it finds.
  - `.claude/rules/api.md` ("Concurrency and error conventions") lists the deliberate last-write-wins lists; the form draft is not one of them.
- Change: Send back the `updatedAt` of the draft the page loaded (null for "no draft") with both the save and the publish, add it to the `where` of `updateDraft` and `publish`, and refuse a null when a draft exists. A mismatch becomes the existing 409 "Reload and try again". `publishForm` must pass on the `updatedAt` its own save returned. `updated_at` is written by the app in whole milliseconds (`timestampNow` in `contract.json`), so comparing it with the value from JSON is exact. Cost: two bodies gain a field, and the person refused must reapply their edits (the local backup in `use-form-backup.ts` still holds them).

### Saving Job details or Requirements from an out-of-date page also undoes a colleague's change
- Where: `apps/web/components/dashboard/jobs/job-details-form.tsx:33-38`, `apps/web/app/actions/jobs.ts:83-86`, `apps/api/src/jobs/jobs.service.ts:98-112`, `apps/api/src/jobs/jobs.repository.ts:117-123`; `apps/api/src/jobs/jobs.service.ts:213-245`, `apps/web/app/actions/jobs.ts:289-304`, `apps/web/components/dashboard/jobs/settings/requirements-editor.tsx:67-79`
- Claim: Fixing a typo in the title from a page loaded earlier also sends that page's old description, so a description a colleague rewrote since is lost for good and the old one returns to the public page. Requirements behave the same: an old page's list becomes the newest version, and applicants are scored against it.
- Evidence: Traced.
  - Details: `useForm` starts from both fields, `onSubmit` sends both whichever one changed, and the update is by `id` only. The form is keyed on `job.id` (`[jobSlug]/page.tsx:19`), so even a refreshed page keeps the old text in the inputs.
  - Requirements: the new version number is "the latest one now, plus 1", read when the save arrives, so UNIQUE (`job_id`, `version`) only stops two saves in the same instant, not a save from an old page. The page already holds the version it loaded (`savedVersion`) but does not send it. The replaced list stays in `job_requirement_versions`, but no page shows it.
  - Company settings had the same fault and was changed to send only what the person changed (`.trail/learnings/2026-12-23-saving-company-settings-must-not-wipe-yahia.md`).
- Change: Details: send only the changed fields. The API schema already allows either one alone, but `updateJob` in the action turns a missing description into `null`, so it must leave the key out instead. Requirements: send the loaded version and answer the existing 409 when it is not the latest. Both are small; two people editing the same field still end with the last one.

### When Publish saves the changes but the publish itself is refused, the reason disappears
- Where: `apps/web/app/actions/forms.ts:55` and `:68-81`, `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/form/page.tsx:32`, `apps/web/components/dashboard/jobs/form-builder/form-builder.tsx:154-165` and `:202-213`, `apps/api/src/forms/forms.service.ts:88-95`
- Claim: A manager removes a question that a Screening rule uses and presses Publish: the dialog closes and the page shows "Draft has unpublished changes" with no error, so it is easy to believe the form is live or not know why it is not. The same happens for any failure of the second request, such as a short API failure.
- Evidence: Traced, not seen in a browser.
  1. `publishForm` calls `saveFormDraft`, which succeeds and calls `revalidatePath('/', 'layout')`.
  2. `POST .../publish` answers 400 and the action returns `formError`.
  3. Because the action revalidated, its response also carries the page rendered again. Next.js resolves the action's result first and then applies the new page (`next/dist/client/components/router-reducer/reducers/server-action-reducer.js:272`, `:306`).
  4. The save changed the draft's `updatedAt`, which is the key of `FormBuilder`, so React mounts a new builder. `formError` and the field errors were state of the old one.
  - A second press does show the message: nothing is unsaved then, so nothing is saved or refreshed. That message still does not say which rule: the API's `errors` name it at `screeningRules.<i>...`, and `applyErrors` puts them on `fields.screeningRules...`, where no input shows them.
- Change: In `publish()`, show a failure as a toast, as opening and closing a Job do (toasts live outside the builder), with the text of the `screeningRules.*` errors so it names the rule. Web only, a few lines.

### A dropped connection while saving the form replaces the whole page; the Job forms fail without a message
- Where: `apps/web/components/dashboard/jobs/form-builder/form-builder.tsx:168-185` and `:191-215`; `apps/web/components/dashboard/jobs/job-details-form.tsx:36-46`; `apps/web/components/dashboard/jobs/new-job-dialog.tsx:53`; `apps/web/lib/api.ts:86`
- Claim: If the browser is offline for a moment, or the web server cannot reach the API, "Save draft" and "Publish" throw inside a transition and the dashboard is replaced by Next.js's error page. In the same case "Save changes" on the Job and "Create job" just stop spinning, with nothing said.
- Evidence: Traced.
  - The actions turn API answers into messages, but `fetch` itself throws when there is no answer, and so does the browser's call to the action. `close-job-button.tsx:43-45` and `job-status-actions.tsx:36-39` say so and catch it; the three Settings sections catch it too. These three components do not.
  - An error thrown inside `startTransition` from `useTransition` goes to the nearest error boundary (`apps/web/node_modules/next/dist/docs/app/getting-started/error-handling.md`, "Note that unhandled errors inside `startTransition`"), and `apps/web/app` has none (A-21).
  - For the two React Hook Form forms, `handleSubmit` clears `isSubmitting` and throws the error again (`react-hook-form/dist/index.esm.mjs:3612-3617`), and nothing catches it.
  - The builder's edits are usually recoverable: they are copied to `localStorage` 500 ms after the last change and offered again after a reload.
- Change: Wrap the four calls in the same `try`/`catch` with `unstable_rethrow` that `close-job-button.tsx` uses, and show "Check your connection and try again." This is separate from A-21: an `error.tsx` would still take the builder off the screen. After a lost answer the save may have worked, so a repeated "Create job" can make a second draft Job.

### Publishing a form and saving Screening rules at the same moment can leave a rule that rejects everyone
- Where: `apps/api/src/forms/forms.service.ts:80-97`, `apps/api/src/jobs/jobs.service.ts:173-198`, `apps/api/src/forms/forms.repository.ts:53`, `apps/api/src/jobs/jobs.repository.ts:153`, `packages/shared/src/screening-rules.ts:266-273`
- Claim: Publish checks the Job's rules against the draft, and saving rules checks them against the published form, but neither check is tied to its write, so if one person does each within the same few milliseconds both pass and the live form gets a rule it was meant to block. If the rule accepts an option the new form replaced, every applicant who answers that question is rejected automatically.
- Evidence: Measured by replaying the statements in this order: publish reads the rules (0); the rule save reads the published form (v1) and writes 1 rule about a v1 question; publish updates the draft (v2 live). Both updates returned a row, and the stored rule's question was not on the live form. Then `evaluateScreeningRules` from `@repo/shared`, with a rule accepting option "Yes" on a form where that option was replaced, rejected the applicant who chose the replacement: "Right to work was Yes, no visa needed, accepted: Unknown option". `parseScreeningRules` refuses that rule on the new form, so only the race lets it in. The window is about three statements wide and needs two people; it is here because the harm is silent, not because it is likely.
- Change: Run the check and the write of each in one transaction that first locks the Job row, so the second one sees the first one's result. This adds a transaction to two rare writes. Fix the out-of-date draft candidate first: its condition on `publish` also stops a draft changing between this check and the publish.

## Checked and left alone

- Open, close, publish and draft updates keep their condition inside the `UPDATE` (`updateFirst` in `@prisma/orm-family-sql/dist/orm-client.mjs`, `updateFirstGraph`), so a double click gives one success and one 409. Creating a Job and its stages is one transaction.
- Saving all three Settings sections at once renders the page after each, about 16 requests where about 8 would do. It is rare, and one Save per section route is the owner's choice.
- `createJob` renders the Jobs list again just before leaving it (3 requests). Creating a Job is not an everyday action.
- `GET /jobs/:slug` runs its last two statements one after the other, and the Settings tab reads the form after the Job. Each costs a few milliseconds.
- `countApplicationsUpTo` stops at 100 ids. `form_versions` and `job_requirement_versions` gain a row per publish or changed save and are kept on purpose; the reads take one row through an index.
- If the answer to a publish or a close is lost after the API did it, the public page's cache is not expired and can show the old state for up to an hour. The API still refuses applications to a closed Job.

## Files

| File | Read | Result |
|---|---|---|
| apps/api/src/forms/dto/save-form.dto.ts | full | nothing |
| apps/api/src/forms/form.ts | full | nothing |
| apps/api/src/forms/forms-repository.module.ts | full | nothing |
| apps/api/src/forms/forms.controller.ts | full | nothing |
| apps/api/src/forms/forms.module.ts | full | nothing |
| apps/api/src/forms/forms.repository.ts | full | Saving or publishing from an out-of-date form builder silently replaces or publishes a colleague's draft; Publishing a form and saving Screening rules at the same moment can leave a rule that rejects everyone |
| apps/api/src/forms/forms.service.ts | full | Saving or publishing from an out-of-date form builder silently replaces or publishes a colleague's draft; When Publish saves the changes but the publish itself is refused, the reason disappears; Publishing a form and saving Screening rules at the same moment can leave a rule that rejects everyone |
| apps/api/src/jobs/dto/create-job.dto.ts | full | nothing |
| apps/api/src/jobs/dto/save-highlighted-questions.dto.ts | full | nothing |
| apps/api/src/jobs/dto/save-rating-criteria.dto.ts | full | nothing |
| apps/api/src/jobs/dto/save-requirements.dto.ts | full | nothing |
| apps/api/src/jobs/dto/save-screening-rules.dto.ts | full | nothing |
| apps/api/src/jobs/dto/update-job.dto.ts | full | nothing |
| apps/api/src/jobs/job.policy.ts | full | nothing |
| apps/api/src/jobs/job.ts | full | nothing |
| apps/api/src/jobs/jobs.controller.ts | full | nothing |
| apps/api/src/jobs/jobs.module.ts | full | nothing |
| apps/api/src/jobs/jobs.repository.ts | full | Saving Job details or Requirements from an out-of-date page also undoes a colleague's change; Publishing a form and saving Screening rules at the same moment can leave a rule that rejects everyone |
| apps/api/src/jobs/jobs.service.ts | full | Saving Job details or Requirements from an out-of-date page also undoes a colleague's change; Publishing a form and saving Screening rules at the same moment can leave a rule that rejects everyone |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/form/page.tsx | full | When Publish saves the changes but the publish itself is refused, the reason disappears |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/layout.tsx | full | nothing |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/page.tsx | full | Saving Job details or Requirements from an out-of-date page also undoes a colleague's change |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/settings/page.tsx | full | nothing |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/page.tsx | full | nothing |
| apps/web/app/actions/forms.ts | full | Saving or publishing from an out-of-date form builder silently replaces or publishes a colleague's draft; When Publish saves the changes but the publish itself is refused, the reason disappears |
| apps/web/app/actions/jobs.ts | full | Saving Job details or Requirements from an out-of-date page also undoes a colleague's change |
| apps/web/components/dashboard/jobs/close-job-button.tsx | full | nothing |
| apps/web/components/dashboard/jobs/job-details-form.tsx | full | Saving Job details or Requirements from an out-of-date page also undoes a colleague's change; A dropped connection while saving the form replaces the whole page; the Job forms fail without a message |
| apps/web/components/dashboard/jobs/job-page.tsx | full | nothing |
| apps/web/components/dashboard/jobs/job-status-actions.tsx | full | nothing |
| apps/web/components/dashboard/jobs/settings/rating-criteria-section.tsx | full | nothing |
| apps/web/components/dashboard/jobs/settings/screening-rules-editor.tsx | full | nothing |
| packages/shared/src/form-fields.ts | full | nothing |
| packages/shared/src/jobs.ts | full | Saving or publishing from an out-of-date form builder silently replaces or publishes a colleague's draft |
| packages/shared/src/preset-keys.ts | full | nothing |
| packages/shared/src/screening-display.ts | full | nothing |
| packages/shared/src/screening-rule-editor.ts | full | nothing |
| packages/shared/src/screening-rules.ts | full | Publishing a form and saving Screening rules at the same moment can leave a rule that rejects everyone |
