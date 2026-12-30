# jobs

"A manager creates, edits, opens and closes a Job, and builds and publishes its form", at 9b6fb48.

## Flows

Statements include the session and the membership lookup (2 on every signed-in route). GET numbers are from `baseline.json`; the writes were counted by running the built `JobsService` and `FormsService` against `farraza_scale` inside one rolled-back transaction, plus those 2. "Re-render" is the current page rendered again inside the action's own response, because the action calls `revalidatePath` (`next/dist/docs/app/guides/server-actions.md`, "A single response carries data and UI"). Request counts are traced, not counted on a running app.

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Jobs list page | 3: companies, users/me, jobs | 2 + 1 + 3 | - | `jobs/page.tsx:44`, `lib/dal.ts:192` |
| Job overview page | 3, or 4 for a manager on a draft or closed Job (form, for the "Open" button) | 2 + 1 + 5 (+ 5) | - | `job-page.tsx:43`, `[jobSlug]/layout.tsx:57`. Layout and page share the reads |
| Form page | 4: companies, users/me, job, form | 2 + 1 + 5 + 5 | localStorage backup | `form/page.tsx:28` |
| Settings page | 4, then 1 action for the Re-check status | 2 + 1 + 5 + 5, then 5 | - | `settings/page.tsx:41` |
| `createJob` | 1 write, 3 for the re-rendered Jobs page, then 3 for the new Job's page | write: 5 in a transaction | - | `actions/jobs.ts:52`, `new-job-dialog.tsx:59`. A `redirect()` in the action would skip the middle 3. Not raised: a Job is not created daily |
| `updateJob` | 1 write + 3 or 4 | write: 4 | 2 public cache tags | `actions/jobs.ts:77` |
| `openJob` / `closeJob` | 1 write + 3 to 5 | write: 5 / 4 | 2 public cache tags | `actions/jobs.ts:112`; the `UPDATE` repeats the status condition (`jobs.repository.ts:167-181`) |
| `saveFormDraft` | 1 write + 4 | write: 5, or 6 for a new draft | - | `actions/forms.ts:33`, `forms.service.ts:29` |
| `publishForm` | 1 or 2 writes + 4 | publish: 6 | 1 public cache tag | `actions/forms.ts:63`, `forms.service.ts:77` |
| Settings "Save changes" | per changed section: 1 write + 4 | rules 5, Requirements 6, Criteria 4 | - | `settings-save.tsx:64`. Three sections are 15 requests. Already counted in `.scratch/limits-audit/03-jobs-candidates-pipeline.md`; not raised, saving two or more sections at once is not daily work |

`updateFirst` was checked: it is one `UPDATE ... WHERE <condition> RETURNING`, so the conditional writes hold when two requests race.

## Candidates

### Saving from an older page silently replaces what a colleague saved
- Where: `apps/api/src/forms/forms.service.ts:46-68`, `apps/api/src/forms/forms.repository.ts:44-50`, `apps/web/app/actions/forms.ts:44-47`, `apps/web/components/dashboard/jobs/form-builder/form-builder.tsx:170,200`; `apps/web/app/actions/jobs.ts:83-86`, `apps/web/components/dashboard/jobs/job-details-form.tsx:38`; `apps/api/src/jobs/jobs.service.ts:221-236`, `apps/web/components/dashboard/jobs/settings/requirements-editor.tsx` (has `savedVersion`, never sends it).
- Claim: when two managers (or one manager in two tabs) have the same Job open, the second save replaces the first person's form questions, job description or Requirements, and nobody is told. The form is the worst case: the draft row is overwritten in place, so the lost questions are nowhere in the database.
- Evidence: Measured, by running the real services on a draft Job of `farraza_scale` and rolling back:
  - Form: both read the draft (4 questions). A saved 4 + A1, A2, A3. B, from the page loaded earlier, saved 4 + B1 and got a success. Stored afterwards: 4 + B1, still one row. The statement is `UPDATE form_versions SET fields, cv_mode, updated_at WHERE id = $4 AND published_at IS NULL`; nothing in it says which draft B had read.
  - Same after a publish: A published A1 to A3; B's old page then saved and published. The live form is version 2 without A1 to A3. The 409 "This draft was just published" only covers a publish landing between two statements of one request.
  - Description: A saved a new description; B changed only the title. The description went back to the old text, because the form always sends both fields.
  - Requirements: B's save from the older list became version 2 without A's Requirement. The UNIQUE key only catches two saves within the same few milliseconds. The old version row does survive here.
  - Related, traced only: "Publish" with nothing unsaved sends no content (`form-builder.tsx:200`), so it publishes whatever draft is stored now, which may be a colleague's unfinished one.
- Change: send what the page was built from and refuse with the existing kind of 409 when it moved on.
  - Form: send the draft's `updatedAt` and the published `version` with save and publish, and add them to the check and the `UPDATE`. `updated_at` on rows the API writes has whole milliseconds (checked), so it survives the JSON trip; rows seeded by SQL do not.
  - Requirements: send `savedVersion` and compare it with the current one. Do the next candidate's fix with it, or this 409 also throws away the draft.
  - Description: send only the fields the person changed (react-hook-form's `dirtyFields`). The API already accepts a partial body, but `descriptionOrNull` turns a missing description into `null`, so the action must leave it out.
  - Cost: people will see "someone else changed this" where today a save goes through. The form builder keeps its local backup, so the refused person's work is not lost.
  - Screening rules, Criteria and Highlighted questions are last-write-wins by decision and are not part of this.

### A refused save of Screening rules throws away the rules the manager just wrote
- Where: `apps/web/app/actions/jobs.ts:251-260` (revalidates on a 400), `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/settings/page.tsx:62` (`key={published.version}`), `apps/web/components/dashboard/jobs/settings/screening-rules-editor.tsx:73,125-127`. Same pattern for Requirements: `actions/jobs.ts:309-312` with `settings/page.tsx:103`.
- Claim: if a new form version is published while a manager has Settings open, and one of their rules uses a question or option that version dropped, the save is refused and all their unsaved rules disappear. The toast says "Fix the rules marked above and try again", but nothing is marked and the rules are gone.
- Evidence: Traced, and the React step reproduced.
  1. The manager opens Settings on form v1 and adds rules. A colleague, or another tab, publishes v2 without one of those questions.
  2. Save: `parseScreeningRules` checks against v2 and answers 400 (`jobs.service.ts:182-190`).
  3. The action calls `revalidatePath(settingsPath)`, so its response carries the page rendered with `published.version` 2.
  4. The editor's `key` changed, so React mounts a new one from `savedRules`; the draft and the errors belonged to the old one.
  - Reproduced with the installed React 19.3.1 in headless Chrome, using a small component with the same shape (keyed editor, async transition, refresh, then set errors): "old rule, my new rule" before the save, "old rule | errors: none" after it. Not run in the real app.
  - This is the exact case the refresh was written for (comment at `actions/jobs.ts:254`), so it fails every time that case happens.
  - Requirements lose the draft the same way on their 409, but today only when two saves land within milliseconds.
- Change: remove `key={published.version}` from `ScreeningRulesEditor`. `fields` is a prop and updates by itself, the errors then land on the right rules, and the card already has a state for "Question no longer on the form". For Requirements, keep the draft when the 409 comes back instead of remounting. Risk: after a publish the editor no longer picks up rules a colleague saved meanwhile, which is already so whenever no form was published.

### A dropped connection while saving the form replaces the whole dashboard with an error page
- Where: `apps/web/components/dashboard/jobs/form-builder/form-builder.tsx:168-185` and `:192-214`; without the crash but with no message: `job-details-form.tsx:36-46`, `new-job-dialog.tsx:51-63`.
- Claim: if the API or the connection fails outright during "Save draft" or "Publish", the action rejects and nothing catches it, so the person loses the page they were working on. Saving a Job's details, or creating a Job, fails with no message at all.
- Evidence: Traced, and the React step reproduced.
  - `apiFetch` does not catch a failed `fetch` (`lib/api.ts`), so the Server Action throws and Next.js rejects the call in the browser (`server-action-reducer.js:350`).
  - `startSaving(async () => { await saveFormDraft(...) })` has no `catch`. React hands an error from an async transition to the nearest error boundary; reproduced with React 19.3.1 in headless Chrome, where the editor was replaced by the boundary. `apps/web/app` has no `error.tsx`, so that is Next.js's own page. A-21 in the ledger is about failed reads; this is a failed write.
  - The questions are not lost for good: `use-form-backup.ts` stores them after 500 ms and offers them after a reload.
  - The other two call the action from `handleSubmit`, which stops the spinner and rethrows, so nothing is shown. For "Create job" that invites a second click, and if only the answer was lost, the second click makes a second Job: running `create` twice gave `audit-probe` and `audit-probe-f98b`. No route deletes a Job.
  - Every other save on these pages catches this ("Check your connection and try again."), for example `close-job-button.tsx:40-46` and `company-settings-form.tsx:52`. These three files are the ones left out.
- Change: the same `try` / `catch` with `unstable_rethrow` in the four callers, showing the message through `setFormError`. A few lines each, no API change.

### If the answer to an open, close or publish is lost, the public page stays wrong and trying again does not fix it
- Where: `apps/web/app/actions/jobs.ts:112-127`, `apps/web/app/actions/forms.ts:75-87`, `apps/web/lib/public-jobs.ts:62-68`.
- Claim: the public page's cache is expired only after a successful answer. If the API saved the change but the answer never arrived, applicants keep the old page for an hour or more, and a second attempt gets a 409, which expires nothing either.
- Evidence: Traced; the 409s are measured (open twice: "This job is already open."; close twice: "Only open jobs can be closed."). How often an answer is lost after the commit is unknown.
  - `getPublicJob` uses `cacheLife('hours')`: refreshed after 1 hour, dropped after 1 day (`cacheLife.md`, "Preset cache profiles"). It also caches "not found".
  - Close: applicants fill in the whole form and are then told the Job stopped accepting applications.
  - Reopen: the link keeps saying the Job does not exist, if someone visited while it was closed.
  - Publish: the page shows the old questions while the API checks against the new ones. An answer to a removed question, or a new required question the page does not show, refuses every submit (`applications.service.ts:187-198`, `packages/shared/src/answers.ts`), and reloading brings back the same cached page. After a reload the builder has nothing left to publish (`form-builder.tsx:218`), so the manager cannot repeat it without another edit.
  - Without any failure: a second manager whose page still says "Open job" gets "already open" and the page keeps the old button, because the 409 does not refresh it. `moveApplication` does refresh on a 409.
- Change: in these two actions, expire the public tags and revalidate on every outcome except a clear refusal (400, 401, 403), so also on a thrown `fetch`, a 5xx and a 409. A few lines. Cost: one extra public read after a failed attempt. An API that commits after the web app has given up can still slip through.

## Checked and left alone

- Reading a Job runs its Requirements and its Application count one after the other (`jobs.service.ts:73-96`). Two short statements, 0.1 ms together; below the bar.
- The Application count behind the Edit limit stops at 100 rows whatever the Job's size (51 buffers).
- `hasPublishedForm` reads a whole form version to answer yes or no: one row.
- Saving a rule while a publish lands within the same milliseconds can leave a rule pointing at a missing question. It never fires, the editor says so, and the next publish refuses it.
- Bodies over Express's 100 kB default are refused with a generic message (`common/body-limits.ts`). A form gets there only with dozens of long choice lists.
- No timer, queue or in-memory state in this unit. Form and Requirement versions pile up one row per publish or changed save, by design.

## Files

| File | Read | Result |
|---|---|---|
| apps/api/src/forms/dto/save-form.dto.ts | in full | nothing |
| apps/api/src/forms/form.ts | in full | nothing |
| apps/api/src/forms/forms-repository.module.ts | in full | nothing |
| apps/api/src/forms/forms.controller.ts | in full | nothing |
| apps/api/src/forms/forms.module.ts | in full | nothing |
| apps/api/src/forms/forms.repository.ts | in full | Saving from an older page silently replaces what a colleague saved |
| apps/api/src/forms/forms.service.ts | in full | Saving from an older page silently replaces what a colleague saved |
| apps/api/src/jobs/dto/create-job.dto.ts | in full | nothing |
| apps/api/src/jobs/dto/save-highlighted-questions.dto.ts | in full | nothing |
| apps/api/src/jobs/dto/save-rating-criteria.dto.ts | in full | nothing |
| apps/api/src/jobs/dto/save-requirements.dto.ts | in full | nothing |
| apps/api/src/jobs/dto/save-screening-rules.dto.ts | in full | nothing |
| apps/api/src/jobs/dto/update-job.dto.ts | in full | nothing |
| apps/api/src/jobs/job.policy.ts | in full | nothing |
| apps/api/src/jobs/job.ts | in full | nothing |
| apps/api/src/jobs/jobs.controller.ts | in full | nothing |
| apps/api/src/jobs/jobs.module.ts | in full | nothing |
| apps/api/src/jobs/jobs.repository.ts | in full | nothing |
| apps/api/src/jobs/jobs.service.ts | in full | Saving from an older page silently replaces what a colleague saved |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/form/page.tsx | in full | nothing |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/layout.tsx | in full | nothing |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/page.tsx | in full | nothing |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/settings/page.tsx | in full | A refused save of Screening rules throws away the rules the manager just wrote |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/page.tsx | in full | nothing |
| apps/web/app/actions/forms.ts | in full | Saving from an older page silently replaces what a colleague saved; If the answer to an open, close or publish is lost, the public page stays wrong and trying again does not fix it |
| apps/web/app/actions/jobs.ts | in full | Saving from an older page silently replaces what a colleague saved; A refused save of Screening rules throws away the rules the manager just wrote; If the answer to an open, close or publish is lost, the public page stays wrong and trying again does not fix it |
| apps/web/components/dashboard/jobs/close-job-button.tsx | in full | nothing |
| apps/web/components/dashboard/jobs/job-details-form.tsx | in full | Saving from an older page silently replaces what a colleague saved; A dropped connection while saving the form replaces the whole dashboard with an error page |
| apps/web/components/dashboard/jobs/job-page.tsx | in full | nothing |
| apps/web/components/dashboard/jobs/job-status-actions.tsx | in full | nothing |
| apps/web/components/dashboard/jobs/settings/rating-criteria-section.tsx | in full | nothing |
| apps/web/components/dashboard/jobs/settings/screening-rules-editor.tsx | in full | A refused save of Screening rules throws away the rules the manager just wrote |
| packages/shared/src/form-fields.ts | in full | nothing |
| packages/shared/src/jobs.ts | in full | nothing |
| packages/shared/src/preset-keys.ts | in full | nothing |
| packages/shared/src/screening-display.ts | in full | nothing |
| packages/shared/src/screening-rule-editor.ts | in full | nothing |
| packages/shared/src/screening-rules.ts | in full | nothing |
