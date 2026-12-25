# apply

Reviewed at 9b6fb48. Statement counts for the GET routes are from `baseline.json`; the POST routes are counted from the code. No page was opened in a browser and no real submit was sent.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Company listing `/{company}`, cached | 0 | 0 | Next.js remote cache | `apps/web/lib/public-jobs.ts:87,124`, `cacheLife('hours')` |
| Company listing, not cached | 2: branding (layout) and jobs (page) | 1 + 2 | - | `layout.tsx:29`, `page.tsx:49,79`. Metadata and page ask for the same entry; Next.js joins identical cached calls (`next/dist/server/use-cache/use-cache-wrapper.js:2106`) |
| Apply page `/{company}/{job}`, cached | 0 | 0 | Next.js remote cache | `public-jobs.ts:48,124` |
| Apply page, not cached | 2: branding and job | 1 + 4 | - | `applications.repository.ts:113` (branding), `:131-155` (company, job with stages, form, Requirements) |
| Choosing a file (`createUpload`) | 1 per file | 5: the 4 of `findOpenJob`, 1 insert | URL signed locally, then the browser PUTs to the bucket | `app/actions/applications.ts:94`, `applications.service.ts:110-174`, `lib/put-file.ts` |
| Sending the form (`submitApplication`) | 1 | 4 reads, 1 file lookup if there are files, then one transaction: candidate upsert, Application, events, 1 update per file, up to 3 result rows, and the Job's date at most about every 12 h | 1 ranged GET per file, in parallel; 1 delete per refused file; 1 queue add when Layer 3 is on | `applications.service.ts:176-279`, `applications.repository.ts:131,204,238-353` |
| Refresh after a submit | 0 | 0 | - | The form shows "Application sent" from its own state (`apply-form.tsx:321`) |

## Candidates

### Publishing a new form strands applicants who are filling in the old one
- Where: `apps/api/src/applications/applications.service.ts:182-199`, `apps/api/src/applications/applications.repository.ts:144-148`, `packages/shared/src/answers.ts:69,211-233`, `apps/web/components/apply/apply-form.tsx:272-298`
- Claim: A submit is checked against the newest published form, not the one the applicant was shown, so if a recruiter publishes a change to an open Job, someone already filling in the form can be refused at the last step. The only way on is to reload, which loses every answer and uploaded file, because the form is kept only in memory.
- Evidence: Traced.
  1. The applicant loads form version 1. Nothing identifying the version is sent to the page or back with the submit (`applications.service.ts:92-102`, `apply-form.tsx:311-320`).
  2. A recruiter publishes version 2 while the Job is open. `FormsService.publish` (`forms/forms.service.ts:77-102`) checks Screening rules only.
  3. The submit reads version 2 (`applications.repository.ts:144-148`) and runs `parseAnswers` on it.
  4. **A required question was added:** the error's path is a question the page does not have, so `apply-form.tsx:287-290` shows "This question needs an answer." beside the buttons, with no such question on screen and no hint to reload.
  5. **An answered question was removed:** the message is "This question is no longer on the form. Reload the page and try again."
  6. Nothing under `components/apply` saves answers in the browser (searched for `localStorage`, `sessionStorage` and `beforeunload`).
  Changing only labels, help text or order does not cause it, because answers are matched by key.
- Change: Return the form version's id with the public job, send it with the submit, and check against that version when it is a published version of this Job. Published versions never change, and `applications.form_version_id` already records which one was used.
  Cost: one more field in the public payload, the submit schema and the form query, and the same for `createUpload`, whose file questions have the same problem. Risks: answers to the older form keep arriving after a publish, so it needs a cut-off (for example a day after the newer version was published). `docs/db-schema.md` §7 states the current rule ("the job's latest published version at submit time"), so this is the owner's decision.
  A cheaper partial fix is a clear message for case 4; it does not save the answers.

### A refused drop hides the uploaded file but still sends it
- Where: `apps/web/components/apply/upload-control.tsx:247-251` (compare `:112-116` and `:209-217`), `apps/web/components/file-upload/file-dropzone.tsx:68-71`, `apps/web/components/apply/attachment-step.tsx:392-404`
- Claim: On a file question with a file already uploaded, dropping two files at once shows "Add one file at a time." and removes the uploaded file from the page, but its id stays in the form. The company then receives a file the applicant believes is gone.
- Evidence: Traced.
  1. After an upload, `onChange(fileId)` stores the id (`:195`). The drop zone stays visible on file questions (`hideDropzoneWithFile` is off) and says "Drop a different file here, or browse".
  2. Dropping two files calls `onReject`, which runs `setUpload(null)`, `onPick?.(null)` and `setRejection(...)`, but not `onChange(null)`. Every other path that clears the file (`send`, `remove`) does call it.
  3. With `upload` null the file row disappears, while the hidden mirror input still holds the id (`:305-312`), so Next and Send work and `answers.<key>` still carries the old file.
  The CV step is not affected: its drop zone is hidden while a file is shown.
- Change: Do not clear the upload in `onReject`; only show the message, so the page and the form agree and the good file is kept. That removes two lines. Calling `onChange(null)` instead also makes them agree, but throws away a good upload.

### A PDF that starts with a blank line is refused and deleted at the last step
- Where: `apps/api/src/storage/file-sniff.ts:20-25`, `apps/api/src/applications/applications.service.ts:430-439,401`
- Claim: A PDF with a line break or spaces before `%PDF-` opens normally, and our own browser reader reads it, but the submit answers "That file isn't really a PDF or DOCX" and deletes it. Uploading the same file again fails the same way, so on a Job that requires a CV that person cannot apply with it.
- Evidence: Measured, with the installed `file-type` 22.4.0 and `unpdf` 3.1.0 on a one-page PDF I generated:

  | Start of the file | `fileTypeFromBuffer` (API) | `unpdf` text (browser) |
  |---|---|---|
  | `%PDF-` | `application/pdf` | read |
  | newline, then `%PDF-` | nothing | read |
  | CRLF, then `%PDF-` | nothing | read |
  | two spaces, then `%PDF-` | nothing | read |

  The refusal and delete are traced: a null type becomes a message (`:430-439`) and the row goes to `discard` (`:401`). The upload step cannot catch it, because it only sees the declared type. Not known: how many real CVs start this way. I had no real sample; from memory, some web tools that generate PDFs do this.
- Change: In `sniffFileType`, when nothing is recognised, skip leading whitespace and accept `%PDF-` as `application/pdf`. A few lines and a test. Allowing only whitespace, not any leading bytes, keeps other formats from passing as a PDF.

### A submit waits for the bucket with no time limit
- Where: `apps/api/src/storage/storage.service.ts:35` (client), `:101-112` and `:125-128` (calls), `apps/api/src/applications/applications.service.ts:381-383,401`, `apps/web/lib/api.ts:86`
- Claim: If the bucket accepts a connection but does not answer, the submit waits until something outside the app cuts it off. The applicant sees a disabled Send button with a spinner, and the SDK's own retries, which could recover from one bad connection, never start.
- Evidence: Measured for the client. The installed `@aws-sdk/client-s3`, set up with the options in `storage.service.ts`, against a local server that accepts connections and never replies:

  | `requestHandler` option | Result |
  |---|---|
  | none (today) | still waiting after 40 s, when I stopped |
  | `requestTimeout: 3000` | logs a warning, still waiting after 15 s |
  | `requestTimeout: 3000, throwOnRequestTimeout: true` | `TimeoutError` after 9.2 s, 3 attempts |

  The types say the same: these timeouts default to 0, "which disables the timeout" (`@smithy/types` 4.21.0, `dist-types/http/httpHandlerInitialization.d.ts`). Traced: `apiFetch` sets no timeout either. The files are read before the transaction, so no database lock is held. Unproven: that the production bucket ever goes silent like this. Logging how long each `readLeadingBytes` takes in production would settle it.
- Change: Pass `requestHandler: { connectionTimeout, requestTimeout, throwOnRequestTimeout: true }` to the `S3Client`. `throwOnRequestTimeout` is needed; without it the timeout is only logged. The same client writes company logos, so the limit must also suit a 900 KB upload; about 5 s each leaves room. After a timeout the applicant gets the general error and can send again, with the files still pending.

### Sending again after a lost reply says the CV failed, though the Application was saved
- Where: `apps/api/src/applications/applications.service.ts:201-203,356-376`, `apps/api/src/applications/applications.repository.ts:204-216`, `apps/web/components/apply/apply-form.tsx:271-280,331-336`
- Claim: If the connection drops after the Application is saved but before the reply arrives, the page tells the applicant to try again. The second attempt says their CV could not be attached and must be uploaded again; only after that upload do they learn they had already applied.
- Evidence: Traced.
  1. The first submit commits and its file becomes `uploaded`. The reply is lost, and the page shows "We couldn't send your application. Check your connection and try again." (`apply-form.tsx:331-336`).
  2. The second submit sends the same file id. `verifyFiles` runs before anything checks for an existing Application and looks only for `pending`, unattached rows, so it throws the 409 "Your CV couldn't be attached to this application. Upload it again and resubmit."
  3. The page clears the CV (`apply-form.tsx:275-277`). The applicant uploads it again, which writes a second row and object, and the third submit answers "You've already applied for this job."
  4. That second file is never attached, so it stays for good (A-05).
  No Application is lost or doubled. Without files the second attempt says "You've already applied" straight away. The existing test "refuses a file that already belongs to another Application" uses a different person, so it does not cover this.
- Change: When `verifyFiles` finds no usable row, check whether this Job already has an Application with the submitted email that holds that same file, and if so answer `{ received: true }`. It costs one indexed read, only on the failing path. File ids are random UUIDs and the email must match too, so it tells a stranger nothing new.

## Checked and left alone

- **Pending uploads (A-05):** still open. The file lookup at submit does not slow down as they pile up: with 20,900 pending rows added in a rolled-back transaction it used the Job and company indexes, 29 buffers and 0.05 ms.
- **`findOpenJob` runs 4 statements in a row**, and uploads do not use its Requirements. They could be combined, but each is a one-row indexed read (14 buffers in total), and the limits pass already set this aside.
- **Two API requests on an uncached public page, and public reads sharing one rate limit:** both were raised in the limits pass (`02-apply-uploads-storage.md`, "Not worth doing" and O3) and left.
- **DOCX files that store `[Content_Types].xml` last:** recognised, also when a 200 KB image pushes it past the 64 KiB read. The one failing layout I found has a preview image over 64 KB before any `word/` entry, and I know of no program that writes that.
- **MP3 files with large cover art** (tested to 300 KB) are recognised.
- **Two submits at the same moment:** the unique keys on Job with candidate, email and phone let one through, and the other rolls back whole.
- **Request size:** the CV text cap, the Server Action limit and the submit route's 1 MB limit agree (`apps/api/src/common/body-limits.ts`).

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/applications/application.ts` | in full | nothing |
| `apps/api/src/applications/applications.controller.ts` | in full (the file is empty, 0 bytes) | nothing |
| `apps/api/src/applications/applications.module.ts` | in full | nothing |
| `apps/api/src/applications/applications.public.controller.ts` | in full | nothing |
| `apps/api/src/applications/applications.repository.ts` | in full | Publishing a new form strands applicants who are filling in the old one; Sending again after a lost reply says the CV failed, though the Application was saved |
| `apps/api/src/applications/applications.service.ts` | in full | Publishing a new form strands applicants who are filling in the old one; A PDF that starts with a blank line is refused and deleted at the last step; A submit waits for the bucket with no time limit; Sending again after a lost reply says the CV failed, though the Application was saved |
| `apps/api/src/applications/dto/create-upload.dto.ts` | in full | nothing |
| `apps/api/src/applications/dto/submit-application.dto.ts` | in full | nothing |
| `apps/api/src/applications/public-company.controller.ts` | in full | nothing |
| `apps/api/src/storage/file-sniff.ts` | in full | A PDF that starts with a blank line is refused and deleted at the last step |
| `apps/api/src/storage/storage.module.ts` | in full | nothing |
| `apps/api/src/storage/storage.service.ts` | in full | A submit waits for the bucket with no time limit |
| `apps/api/src/storage/storage.ts` | in full | nothing |
| `apps/web/app/(public)/[companySlug]/[jobSlug]/not-found.tsx` | in full | nothing |
| `apps/web/app/(public)/[companySlug]/[jobSlug]/page.tsx` | in full | nothing |
| `apps/web/app/(public)/[companySlug]/layout.tsx` | in full | nothing |
| `apps/web/app/(public)/[companySlug]/page.tsx` | in full | nothing |
| `apps/web/app/(public)/layout.tsx` | in full | nothing |
| `apps/web/components/apply/upload-control.tsx` | in full | A refused drop hides the uploaded file but still sends it |
| `apps/web/lib/compress-image.ts` | in full | nothing |
| `apps/web/lib/media-duration.ts` | in full | nothing |
| `apps/web/lib/public-jobs.ts` | in full | nothing |
| `apps/web/lib/put-file.ts` | in full | nothing (no timeout, but the applicant can cancel the upload) |
| `packages/shared/src/answer-text.ts` | in full | nothing |
| `packages/shared/src/answers.ts` | in full | Publishing a new form strands applicants who are filling in the old one |
| `packages/shared/src/applications.ts` | in full | nothing |
| `packages/shared/src/dates.ts` | in full | nothing |
| `packages/shared/src/file-preview.ts` | in full | nothing |
| `packages/shared/src/files.ts` | in full | nothing |
| `packages/shared/src/image-upload.ts` | in full | nothing |
| `packages/shared/src/phone.ts` | in full | nothing |
