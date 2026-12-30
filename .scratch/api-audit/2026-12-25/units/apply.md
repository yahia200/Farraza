# apply

Reviewed at 9b6fb48. Database numbers are from `farraza_scale`; the statement counts for the two POST routes are counted from the code, not logged. Test scripts were run from the temp directory against the installed packages; nothing was written to a database.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Company page `/{companySlug}` | 0 with a warm cache; 2 on a miss or a refresh of an old entry: branding (layout) and the job list (page) | 1 + 2 | - | `[companySlug]/layout.tsx:29`, `[companySlug]/page.tsx:49,79`. `generateMetadata` and the page call the same cached function; Next joins them into one (`next/dist/server/use-cache/use-cache-wrapper.js:2106-2119`). See candidate 4 |
| Apply page `/{companySlug}/{jobSlug}` | 0 warm; 2 on a miss or refresh: branding and the job | 1 + 4 | - | `layout.tsx:29`, `[jobSlug]/page.tsx:31,54`. Baseline: 4 statements, 10 rows, 2,582 bytes, 4 ms |
| `GET /public/:companySlug/:jobSlug` | - | 4 in a row: company, job with stages, form, Requirements | - | `applications.repository.ts:135-155`. The Requirements are read and not used here or by the upload route: one tiny statement behind a cache, under the bar |
| `createUpload` action, once per chosen file or "Try again" | 1 | 5: the 4 above, then the `files` insert | Signing the URL is local work, no call to the bucket | `app/actions/applications.ts:94`, `applications.service.ts:110-173`. Row first or URL first makes no difference to the applicant; an unused row is A-05 |
| Browser to bucket | 0 | 0 | 1 PUT | `lib/put-file.ts:53`. Large images are shrunk first (`lib/compress-image.ts:36`), media lengths read locally with a 15 s limit (`lib/media-duration.ts:49`) |
| `submitApplication` action, form with a CV, Requirements and Layer 3 on | 1 | 4 (open job) + 1 (files) + a transaction of 7: candidate, application, events, one update per file, CV text, Requirement result, match score; + 1 on the Job at most every 12 hours | 1 ranged GET of 64 KiB per file, in parallel; 1 `queue.add` after the commit | `applications.service.ts:176-279`, `applications.repository.ts:238-353`. The per-file update loop (`:272`) is one statement per uploaded file, normally 1 to 3 |
| Refused file | - | 1 delete per file | 1 DELETE per file | `applications.service.ts:401,449-459`. Object first, then the row, so a failed delete leaves a row that A-05's cleanup can find |

Checked and left alone:

- Double click, or two people at once: Send is disabled while pending (`apply-form.tsx:551`), and `UNIQUE (job_id, email)`, `UNIQUE (job_id, phone)` and the conditional file update (`applications.repository.ts:276-296`) decide the race in the database.
- Body size: the submit route takes 1 MB (`common/body-limits.ts`), the CV text is cut at 50,000 units without splitting an emoji.
- A later application with the same email replaces the candidate's name and phone for the company (`applications.repository.ts:241-245`). `docs/db-schema.md` §3.8 and §3.9 describe this ("keeps only the latest").
- A PDF with a blank line before `%PDF` is not recognised and is refused. I have no evidence of how often such files occur.

## Candidates

### 1. A retry after a lost answer tells the applicant their CV failed, when the application was saved
- Where: `apps/api/src/applications/applications.service.ts:203,356-374` (files checked first), `apps/api/src/applications/applications.repository.ts:211-212,359` (the duplicate is only found later, in the transaction), `apps/web/components/apply/apply-form.tsx:275-277,331-336`
- Claim: The API saves the application but the answer never reaches the browser (a dropped mobile connection, a function timeout), so the page says "We couldn't send your application. Check your connection and try again." Pressing Send again answers "Your CV couldn't be attached to this application. Upload it again and resubmit.", clears the CV, and only after a second upload says "You've already applied for this job."; that second upload is one more orphan (A-05) and the detour uses 2 more of the 5 submits allowed in 10 minutes.
- Evidence: Traced, with the file lookup replayed.
  - The first submit sets the file to `uploaded` and attaches it. For a CV of a saved application, the lookup's conditions (`status = 'pending'`, `application_id IS NULL`) return 0 rows, so `verifyFiles` throws the file conflict at line 374, before the transaction that would report the duplicate.
  - The answer is sent only after `queue.add` (`applications.service.ts:272`). A refusal is caught, but a hang is not: the queue's `pg` pool is created without `connectionTimeoutMillis` (`recheck/recheck.module.ts:49`), which `pg-pool` treats as no limit. That is a second way to lose the answer after the commit.
  - The existing spec "refuses a file that already belongs to another Application" covers a different person using the file, not the same person retrying.
- Change: in `verifyFiles`, when a file is not found, look for an application of this Job with the same email or phone before throwing, and answer "You've already applied for this job." (or success, if that application holds this very file). It runs only on the failure path: 7 buffers, 0.3 ms with the two unique indexes. Risk: low; a stranger who sends someone's email with a made-up file id learns that they applied, which the duplicate answer already reveals today.

### 2. A valid DOCX can be refused and deleted when its content list sits on the 64 KiB line
- Where: `apps/api/src/storage/file-sniff.ts:15`, `apps/api/src/applications/applications.service.ts:419-439` (refusal), `:401,449-459` (deletion)
- Claim: Only the first 64 KiB of an upload are looked at, and `file-type` answers plain `application/zip` when `[Content_Types].xml` is cut off by that limit. The applicant is told "That file isn't really a PDF or DOCX", the object is deleted, and every retry with the same file ends the same way.
- Evidence: Measured with a real file and the installed `file-type`.
  - The comment in `file-sniff.ts` relies on Word writing that entry first. LibreOffice writes it last: its export listed `word/document.xml` first and `[Content_Types].xml` as the final entry.
  - A 66,489-byte CV with a photo, exported by LibreOffice, has the entry at byte 65,348. Whole file: DOCX. First 65,536 bytes: `application/zip`.
  - It is rare. For that file, 348 cut positions out of its whole length fail (65,397 to 65,744). A cut before the entry is recognised from the `word/` folder, so only files whose entry straddles the line are hit.
  - A DOCX whose first entry is larger than 64 KiB and outside `word/` (a big thumbnail) fails too, if the content list is not first. That one was built by hand; I know of no program that writes it.
- Change: when the sniffed type is `application/zip` and the object is larger than what was read, read the whole object once (a CV is at most 5 MB, a document 20 MB) and sniff again before refusing. No cost for other uploads. Risk: low; up to 20 MB in memory for one request.

### 3. If the scoring queue's first connection fails, that API instance never queues a score again
- Where: `apps/api/src/embedding-match/match-scoring.queue.ts:41`, `apps/api/src/applications/applications.service.ts:286-294` (error swallowed), `apps/api/src/recheck/recheck.module.ts:41-50`, `apps/api/node_modules/bullmq/dist/esm/postgres/postgres-connection.js:150-155`
- Claim: BullMQ keeps the result of its first connection attempt, including a failure, and every later `add` gets that same old error even when Postgres is back. Applications submitted to that instance are saved but stay on "Scoring..." until a manager presses Re-check, at least 15 minutes later; only a log line says so.
- Evidence: Measured for the queue, traced for the app.
  - A `Queue` was pointed at a local gate in front of Postgres. Gate closed: `add` failed with `ECONNRESET`. Gate open, and a plain `pg` pool through it answering: `add` failed again in 0 ms with the same `ECONNRESET`, twice. A new `Queue` through the open gate connected.
  - The `Queue` constructor starts that first attempt and ignores its failure (`bullmq/dist/esm/classes/queue.js:41-54`), so the API still boots. With scale to zero, each cold start makes the attempt again.
  - It needs the queue's connection to fail while the app's own succeeds moments later. That is most plausible with `QUEUE_DATABASE_URL` set, because it is then a different endpoint. I did not check whether production sets it.
  - Applies only with Layer 3 on. The Re-check queue uses the same class; that is outside this unit.
- Change: at startup, wait for the queue to be ready (`await this.queue.waitUntilReady()` in `onModuleInit`) so a failed first connection stops the boot and Cloud Run starts a new instance. Cost: the API then refuses to start when only the queue's database is unreachable. The alternative, replacing the `Queue` after a failure, keeps the API up but is more code.

### 4. Every public page asks the API for the company's branding separately, and fails if that request fails
- Where: `apps/web/app/(public)/[companySlug]/layout.tsx:28-30`, `apps/web/lib/public-jobs.ts:124-139`, `apps/web/app/(public)/[companySlug]/page.tsx:79`, `apps/web/app/(public)/[companySlug]/[jobSlug]/page.tsx:54`
- Claim: A visit that finds the cache empty or more than an hour old makes 2 API requests, although the job and the job list already carry the same name, logo and color. If only the branding request fails while its cache is empty (a first visit, more than a day without one, or right after the company's settings are saved), the whole apply page is replaced by Next.js's error page for the sake of a background color.
- Evidence: Traced.
  - `getPublicJob` and `getCompanyJobs` both return `company.brandColor` (`applications.service.ts:93-98`, `applications.repository.ts:98-106`); the layout uses nothing else from branding.
  - `cacheLife('hours')` refreshes after 1 hour and expires after 1 day (`next/dist/docs/app/api-reference/functions/cacheLife.md:144`), so on a page visited less than hourly, each visit costs 2 requests instead of 1. On a busy page the saving is about one request per company per hour.
  - `getBranding` throws on any answer other than 200 and 404, the layout does not catch it, and `apps/web/app` has no `error.tsx` (A-21).
- Change: two sizes. Smallest: catch the error in the layout and render without the color, as it already does for an unknown company; that fixes the failure only. To save the request as well: move the colored frame into a component that both pages render from the data they already have, and drop the branding read. The layout's comment shows the separate read was a deliberate choice, to avoid loading a job just for its color; this change does not bring that back. Risk: the loading state would show without the brand color unless the pages wait for their data before rendering.

### 5. A bucket that stops answering holds a submit open with no limit
- Where: `apps/api/src/storage/storage.service.ts:35-52` (client without timeouts), `:125-133`; reached from `apps/api/src/applications/applications.service.ts:381-383`
- Claim: The S3 client has no connection or request timeout, so if the bucket accepts the connection and then goes silent, the submit waits until the platform cuts it off, and the SDK's own retries never start. The applicant sees only the spinner; nothing is lost, because this happens before anything is saved.
- Evidence: Measured. The same `GetObject` against a local server that accepts and never answers was still waiting after 50 s with the client configured as in `storage.service.ts`. With `connectionTimeout: 3000`, `requestTimeout: 5000` and `throwOnRequestTimeout: true` it made its 3 attempts and failed after 15.1 s. The defaults are documented as 0, "which disables the timeout" (`@smithy/types/dist-types/http/httpHandlerInitialization.d.ts:22-49`).
- Change: pass those three options as `requestHandler` when the client is created. The logo upload shares the client and sends at most 900 KB, so 5 s should be checked against a slow link before choosing the number.

## Files

| File | Read | Result |
|---|---|---|
| apps/api/src/applications/application.ts | full | nothing |
| apps/api/src/applications/applications.controller.ts | full (the file is empty) | nothing |
| apps/api/src/applications/applications.module.ts | full | nothing |
| apps/api/src/applications/applications.public.controller.ts | full | nothing |
| apps/api/src/applications/applications.repository.ts | full | 1 |
| apps/api/src/applications/applications.service.ts | full | 1, 2, 3, 5 |
| apps/api/src/applications/dto/create-upload.dto.ts | full | nothing |
| apps/api/src/applications/dto/submit-application.dto.ts | full | nothing |
| apps/api/src/applications/public-company.controller.ts | full | nothing |
| apps/api/src/storage/file-sniff.ts | full | 2 |
| apps/api/src/storage/storage.module.ts | full | nothing |
| apps/api/src/storage/storage.service.ts | full | 5 |
| apps/api/src/storage/storage.ts | full | nothing |
| apps/web/app/(public)/[companySlug]/[jobSlug]/not-found.tsx | full | nothing |
| apps/web/app/(public)/[companySlug]/[jobSlug]/page.tsx | full | 4 |
| apps/web/app/(public)/[companySlug]/layout.tsx | full | 4 |
| apps/web/app/(public)/[companySlug]/page.tsx | full | 4 |
| apps/web/app/(public)/layout.tsx | full | nothing |
| apps/web/components/apply/upload-control.tsx | full | nothing |
| apps/web/lib/compress-image.ts | full | nothing |
| apps/web/lib/media-duration.ts | full | nothing |
| apps/web/lib/public-jobs.ts | full | 4 |
| apps/web/lib/put-file.ts | full | nothing |
| packages/shared/src/answer-text.ts | full | nothing |
| packages/shared/src/answers.ts | full | nothing |
| packages/shared/src/applications.ts | full | nothing |
| packages/shared/src/dates.ts | full | nothing |
| packages/shared/src/file-preview.ts | full | nothing |
| packages/shared/src/files.ts | full | nothing |
| packages/shared/src/image-upload.ts | full | nothing |
| packages/shared/src/phone.ts | full | nothing |

The numbers in "Result" are the candidates above: 1 retry after a lost answer, 2 valid DOCX refused, 3 queue never recovers, 4 branding asked for separately, 5 no storage timeout.
