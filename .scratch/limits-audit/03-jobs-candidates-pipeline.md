# Jobs, candidates and pipeline

Scope: `apps/api/src/{jobs,pipeline,forms}` and the web code that calls them. Report only. Sized for a small company (a few open jobs, about 100 applicants per job, 1-5 HR members). `.scratch/row-reads` work is not repeated.

"Requests" = API (Cloud Run) requests. Page-load figures are the ones measured in `.scratch/row-reads/report.md` ("Measured after the build"). **Figures for writes are counted from the code, not measured.** Statement counts assume one statement per ORM read; an `include` may be more.

## Cost per load and per action

| Page or action | Requests | DB statements (about) | What they are |
|---|---|---|---|
| Job overview | 3 (measured) | 8 | users/me, companies, job |
| Candidates page | 5 (measured) | 25 | users/me, companies, job, board, form (form only for people who manage jobs) |
| Open a candidate | 5 (measured) | 25 | users/me, companies, job, application detail, mark seen |
| Move stage, board | 6 | 30 | POST move, then the 5 candidates-page reads again |
| Move or rate, sheet open | 7 (6 for interviewers) | 35-40 | the write, then the 5 reads plus application detail |
| Tick a highlighted question | 6 | 30 | PUT, then the 5 reads |
| Add a note | 7 | 35-40 | as rate |
| Settings page | 6 | 20 | users/me, companies, job, form, then re-check count and re-check status |
| Save settings | 5 per changed section | up to 15 per section | PUT, then users/me, companies, job, form. Three sections = 15 requests |

Why a write re-reads everything: each action calls `revalidatePath` (`apps/web/app/actions/applications.ts:298,346`, `jobs.ts:172,219,270`), and `'use cache: private'` stores nothing on the server between requests (`apps/web/node_modules/next/dist/docs/app/api-reference/directives/use-cache-private.md`), so every read on the page runs again.

## Over-estimated defaults

| # | What (file:line) | Current | Suggested | Why | Effect on existing data/users | Confidence |
|---|---|---|---|---|---|---|
| 1 | Long answer: default limit of a new question (`apps/web/components/dashboard/jobs/form-builder/field-types.ts:65`) | 5,000 characters | 1,500 | 5,000 is about two pages per question. The app's own Preset for a long text uses 1,500 (`presets.ts:95`), the seed uses 2,000. Also bounds the answers the board reads when a long-answer job has highlighted questions | None. The limit is stored on each question, so only newly added questions change | High |
| 2 | Long answer: highest limit a recruiter may set (`packages/shared/src/form-fields.ts:68`) | 10,000 | 5,000, or leave | No hiring question needs more | **Lowering breaks saving a draft or publishing for any form that already has a higher value** (the whole field list is re-parsed). Count such rows first. Low value: change #1 and leave this | Medium (leave) |
| 3 | File question: suggested size for documents, also the default of a new file question (`packages/shared/src/files.ts:103`) | 10 MB | 5 MB | The CV slot already caps at 5 MB (`files.ts:17`), and these are the same kind of file | Stored questions keep their own value. One side effect: the builder only auto-adjusts a size that equals the suggestion (`file-config-editor.tsx:60`), so old 10 MB questions stop auto-adjusting | Medium |
| 4 | File question: hard cap (`packages/shared/src/files.ts:96`) | 200 MB (video suggestion 100 MB) | keep 100 suggested; cap 100 MB | 200 MB is a heavy upload for an applicant. Costs storage, not DB or requests, so low priority | Lowering the cap breaks re-saving a form set above it | Low |

One value that looks **too small**, not too large:

- **View link lifetime for video and audio** (`apps/api/src/storage/storage.ts:29`, 300 s, used by `createViewUrl`). The player streams with range requests against that one signed link (`file-viewers.tsx`, `MediaViewer`). A recruiter who pauses a video for more than 5 minutes, or watches a long one, would probably see playback fail. **Inferred, not tested** (from memory: the bucket checks expiry on each new request). Suggested: 1 hour for view links only; keep 5 minutes for downloads.

## Optimisations

Ranked by value.

### 1. Put the picker's questions in the board response
- Where: `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/layout.tsx` (`Candidates`), `apps/api/src/pipeline/pipeline.service.ts:131-133`.
- Now: managers make a second request, `GET .../form` (2 auth statements + job + draft + published), only to list the questions for the highlighted-questions picker. When the job has highlighted questions, the board has already read the same published form, so it is read twice. It runs on every candidates load **and after every move, rating, note and tick**.
- Change: `board()` returns `pickerQuestions` (key, label, kind) from the latest published form; the page drops `getJobForm`.
- Saves: 1 request and about 4-5 statements on each of those.
- Effort: S. Trade-off: the board reads the published form even when nothing is highlighted (1 statement), interviewers included.

### 2. Do not save and re-read on every single rating click
- Where: `apps/web/components/dashboard/candidates/rating-control.tsx:67-93`; same pattern in `highlighted-questions-picker.tsx:69-73`.
- Now: each click is one action. Rating one candidate on the overall plus 5 criteria is 6 clicks = 6 x 7 = **42 requests** and, at 100 applicants, 6 board re-reads (about 1,500 rows each on the large test tenant, measured; a few hundred for a small company). Three highlighted-question ticks = 18 requests.
- Change: rating: collect changes and send once after about 1 s of no clicks (the API already takes several criteria in one body). Picker: save when the popover closes.
- Saves: in the example, 42 requests to 7; picker 18 to 6.
- Effort: S-M. Trade-off: the rating must be flushed when the sheet closes or the component unmounts, or a last click is lost. The picker change means the table behind updates on close, not on each tick. A plain "Save rating" button is the other conventional option.

### 3. One request for the re-check count and status
- Where: `apps/web/components/dashboard/jobs/settings/recheck-control.tsx:90-117`; API routes under `jobs/:jobSlug/recheck`.
- Now: every Settings visit (and every Requirements save, because the control remounts) sends two actions, one after the other: Next runs Server Functions one at a time (`apps/web/node_modules/next/dist/docs/app/getting-started/mutating-data.md`, "Good to know"). Each repeats the auth and job lookups.
- Change: `GET .../recheck` returns `{ count, status }`.
- Saves: 1 request, about 3 statements, and one round trip before the button is ready.
- Effort: S. Trade-off: none of note.

### 4. Slower re-check polling (only after checking one thing)
- Where: `recheck-control.tsx:16` (`POLL_INTERVAL_MS = 1500`).
- Now: about 40 requests per minute of a running re-check.
- Change: 3 s.
- Saves: half the polls.
- Effort: S. **Trade-off: the API scales to zero and does not keep CPU always allocated, so these polls may be what keeps the re-check running.** Polling half as often could make a run slower. Unmeasured. For about 100 applicants, runs are short and the saving is small; I would leave 1.5 s until a run is timed in production.

## Checked and fine

- **No missing indexes worth adding at this size.** Board, detail, notes, events, ratings, files, stages, jobs and form reads are covered (`contract.prisma`). The extra indexes noted as follow-ups in `report.md` only matter for much larger tenants.
- **Unpaged board and table.** About 100 cards; paging was measured and ruled out in `report.md`.
- Board cards select only their columns; `answers` are read only with highlighted questions (`pipeline.repository.ts`, `findCards`, `findCardsWithAnswers`).
- Board markers are three grouped queries, never one per card. Detail reads run in parallel and only when a candidate is opened.
- Job list returns whole rows (description, screening rules) for a few jobs: trivial.
- Job and view tabs have no `prefetch`; file links are minted per click, nothing fetched in the sheet until then.
- `revalidatePath('/', 'layout')` on job and form saves is broad but those are rare.
- Limits that are sensible: 50 questions, 50 options, question 200 and help 500 characters, short answer default 200 (cap 500), title 120, description 10,000 (generous, harmless), note 5,000, 20 screening rules, 10 requirements x 15 keywords, 3 highlighted questions, 5 rating criteria, DOCX preview 10 MB, global throttle 100/min, upload link 300 s.

## Questions for the owner

1. Long answer default: 1,500 characters (about 250 words) or 1,000?
2. Requirements lock at 100 applications (`packages/shared/src/requirement-edit-limit.ts:6`) equals your typical busiest job, and the code calls it a placeholder. It is not clearly broken, so no change is proposed. Do you want managers locked out at exactly that point?
3. Do applicants send long video or audio answers? If so, the view link lifetime above is worth testing first.
