# Reducing database row reads: review of 2026-12-24

Review only. No application code or schema was changed. Five reviewers took one chunk of the API each. Tickets 01 to 11 built the suggestions afterwards; [the last section](#measured-after-the-build) has what was measured then.

## How it was measured

- Scratch database `rowreads_scale`: the dev schema plus synthetic data. 200 companies and about 50k Applications. The large tenant (`company-1`) has 40 Jobs, 12 of them open, and about 10k Applications (312 per non-draft Job).
- "Rows" = rows read by scan nodes in `EXPLAIN ANALYZE`, including rows removed by a filter. Index entries read by bitmap index scans are listed separately.
- **M** = measured. **E** = estimated from measured parts. Timings are local (Postgres JIT on unless stated), so compare them with each other, not with production.
- Re-checked by the coordinating session: the two overview queries in A2 and A3, the flag-plus-index result in B1, and the `password_hash` columns in the captured SQL.

## Before and after, per action (large tenant)

The "After" column here is the review's estimate. The measured figures are in the last section.

| Action | Before | After all suggestions |
|---|---|---|
| Company overview, admin | 8 queries, 10,600 rows, 8.2M index entries (M) | 3-4 queries, 250-700 rows (E) |
| Company overview, interviewer | 64,600 rows (M) | about 2,000 (E) |
| "Show all" New applications, per page | 5,330 rows, 600 ms (M) | 26-50 rows (E) |
| Job Overview page load | 15 API requests (M), 2,900 rows (E) | 5 requests (M), 345 rows or fewer (E) |
| Candidates page load | 19 requests (M), 4,760 rows (E) | 7 requests (M), 1,885 rows (E); about 1,000 with C2 |
| Open a candidate | 15 requests (M), 3,800 rows (E) | about 50 rows with A1 and B2 (E) |
| Board re-read after a rating or move | 1,530 rows (M) | 634 with C2 (E) |
| Re-check, 120 applications, Layer 3 on | 1,215 statements (M) | about 370 (E) |
| Idle queue, always-on API | 144k statements a day (M) | about 8k a day (E) |

## A. Small changes, no schema change

### A1. Remove `prefetch` from the job tabs and the Table/Board toggle
`apps/web/components/dashboard/jobs/job-tabs.tsx:55`, `apps/web/components/dashboard/candidates/candidates-view-toggle.tsx:49`.
Each prefetch link is its own server render, and `use cache: private` keeps nothing on the server, so every job page also reads tabs nobody opened, including the board.
Measured on a production build of a scratch copy against a mock API, before to after removing both: Job Overview 15 to 5 requests, Candidates 19 to 7, open a candidate 15 to 8. Clicking the Candidates tab 7 s after load made 4 requests both ways, so the prefetched data was not reused there.
Trade-off: a tab click may show a skeleton briefly (not measured). The prefetch was deliberate (see the component comments), and `.claude/rules/web.md` may need updating.
Docs: `apps/web/node_modules/next/dist/docs/app/guides/optimizing-prefetching.md`.

### A2. Filter the unseen query's open-Job check by company
`apps/api/src/overview/overview.repository.ts:349`. `job.some(status = 'open')` has no company condition, so admins and recruiters cause a scan of every company's Jobs.
Count query at a 30-day watermark: 5,277 rows, 4.5M index entries, 218-327 ms to 4,308 rows, 137k entries, 28 ms (M). No behaviour change. B1 replaces this with a list of open Job ids.

### A3. Waiting for your rating: look up the interview Stage ids first
`overview.repository.ts:264-282`, interviewers only. 16,226 to 582 rows per query (M), and there are two (count and list). Grows only with Applications in interview. No behaviour change. At this data size it saves pages (3,799 to 1,885 buffers) but not time (10 ms vs 16 ms).

### A4. Stop counting every Application on every job page
`apps/api/src/jobs/jobs.service.ts:79-87`, `jobs.repository.ts:92-97`. The count only answers "are there 100 or more?" (`requirementsLocked`). Select at most 100 ids instead: 312 rows to 100, flat as the Job grows (M for the query), and about 10.9k index entries go away too (**wrong**, see "Corrections" in the last section). No behaviour change. A stored counter is not recommended: every submit would lock the Job row.

### A5. Select only what is used in includes
`apps/api/src/pipeline/pipeline.repository.ts:277,284` include `author` and `user` whole, which loads **`password_hash` and email** into API memory (verified in the captured SQL; they are not returned to the browser). `listForCompany` and `findMember` do the same. Overview lists load whole Job rows including the description and JSONB columns (`overview.repository.ts:141,181,246`). Rows do not change; bytes and exposure do.
Docs: `.claude/skills/prisma-8/references/queries.md` (include refinement).

### A6. Fetch `/form` once per job page
`jobs/[jobSlug]/layout.tsx` `hasPublishedForm` and the page's `getJobForm` call the same endpoint (2 requests, M). Skip the first when the Job is open. Saves 1 request (E).

## B. Recommended structural changes

### B1. Store "rejected by screening" on the Application, and index for the unseen query
- New column `applications.screening_rejected`, set at submit (`applications.repository.ts:247`) and cleared on any move (`pipeline.repository.ts:451`). It replaces the `EXISTS`/`NOT EXISTS` over `application_events`, which at some watermarks scans every event on the platform (up to 307k rows, M).
- Replace the `company_id` index with `(company_id, submitted_at, id, job_id, status, screening_rejected)`, and filter by the open Job ids.

Unseen count, measured in a rolled-back transaction:

| Watermark | Now (rows / index entries / ms, JIT off) | With B1 | With B1 and C1 |
|---|---|---|---|
| 1 day | 4,754 / 4.5M / 209 | 29 / 0 / 0.2 | 29 / 0.1 ms |
| 30 days | 5,277 / 4.5M / 219 | 606 / 0 / 1.6 | 475 / 0.6 ms |
| 400 days | 13,169 / 4.5M / 342 | 8,771 / 0 / 6.9 | 469 / 0.6 ms |

**The column, the query and the index must land together.** The index alone on today's query read about 300k rows.
Cost: one column, two writes, seed scripts, spec fakes. Same behaviour.
Later "Show all" pages still walk past rows already shown, because the cursor condition is an `EXISTS` (E).

### B2. Make the candidate sheet its own route
`?application=` is a search param of the Candidates page, so opening a candidate renders the board again (1,530 rows; grows with applicants). A child route under a layout that holds the board does not re-render it. `?view=` then has to become client state, because layouts get no search params. Medium web refactor; not tried.
Docs: `apps/web/node_modules/next/dist/docs/app/getting-started/linking-and-navigating.md`.

### B3. Re-check: reuse stored CV vectors and stop recounting
- `embedding-match.service.ts:53-150`: a Requirements edit re-embeds every CV although no CV changed, and re-reads the same Requirement vectors per Application. Reuse stored chunk vectors when model and `CHUNKER_VERSION` match, and load Requirements once per run. About 10 statements per Application to about 3 (M to E). `findChunkVectors` currently has no production caller.
- `recheck.service.ts:135-166`: every 50-Application chunk recounts the whole Job, so a run is quadratic (about 8-16M rows for a 10k-Application Job, E). Count once per Requirements version. The progress total would no longer include Applications submitted mid-run, which are checked at submit anyway.

### B4. Quieter idle queue
`recheck/recheck.processor.ts:12`, `embedding-match/match-scoring.processor.ts:28`: set `drainDelay: 300` (seconds; a new job still wakes the worker, picked up in 40 ms, M) and do not start the scoring worker without an embedder. 144k to about 8k statements a day (E). Leave `stalledInterval` low: raising it to 600,000 ms left a killed job unrecovered after 200 s (M). Only matters while the API has CPU.
Docs: `apps/api/node_modules/bullmq/dist/esm/interfaces/worker-options.d.ts`.

## C. Owner decisions

### C1. Cap the New applications total at "99+"
Behaviour change: totals above 99 are not exact. Without it, the count grows for a Member who never presses "Mark all as seen". Numbers in the B1 table. Alternative: stop counting Applications older than 30 days.

### C2. Store board add-ons on `applications`
`rating_count`, `rating_sum`, `missed_must_have`, `match_status`, `match_reason`, `match_score`. Board 8 queries and 1,530 rows to 5 and 634 (E). `saveRating` must lock the Application row before recounting, and re-check and scoring write one more row. It also enables server-side sort and filter. Suggested: not yet; do B2 first and revisit.

## Minor (round trips, not rows)
- Session + user and company + membership are each 2 queries that could be 1: 4 queries to 2 on every authenticated request (M).
- Put membership `id` and `applicationsSeenBefore` on `request.membership` to drop a repeat lookup on overview and mark-seen.
- `getCompany` in `apps/web/lib/dal.ts:113` could read from the company list: overview load 4 to 3 requests.
- Mark seen: one `INSERT ... SELECT ... ON CONFLICT DO NOTHING`, 7 queries to 3.
- Return files inside candidate detail: about 5 fewer queries per open.
- `cacheLife('hours')` in `apps/web/lib/public-jobs.ts` (every edit already calls `updateTag`). Edits made outside the web actions would then take up to an hour to show. Docs: `apps/web/node_modules/next/dist/docs/app/api-reference/functions/cacheLife.md`.

## Checked and left alone
- Pagination of the board: at 312 per Job, a page of 50 plus stage counts read more rows than the unpaged query. Revisit for Jobs in the thousands (already in `docs/feature-backlog.md`).
- Public pages, uploads and submit: a handful of indexed rows.
- Job list, drafts, quiet and recent Jobs: small.
- Auth, session and membership lookups: about 4 indexed rows per request.
- Queue job table growth: bounded.

## Found along the way (not row reads)
- **Background jobs may stall in production** (inferred, not tested): with Cloud Run request-based billing, CPU exists only during requests, so scoring can stay `pending` and a Re-check may only advance while the status poll runs.
- `password_hash` over-selection (A5).
- Abandoned uploads are never cleaned up.
- `CLAUDE.md` points to Next's docs under `01-app/`; the installed folder is `app/`.
- "Database billed by rows": Postgres hosts such as Neon bill compute time and storage, not rows (from memory, check the current pricing). Rows matter through latency and compute.

## Measured after the build

Measured on 2026-12-24 on `perf/row-reads` (tickets 01 to 11 merged).

### How

- A production build (`pnpm build`, then `next start -p 3252`), the real API on port 3251 and headless Chromium, hard loads. Ports 3000 and 3001 were not used.
- Every statement the API sent was logged, then run again with its values under `EXPLAIN (ANALYZE, BUFFERS)` in a rolled-back transaction (JIT at the default). "Rows" and "index entries" mean what they mean above. Entries an index skips on its own `Index Cond` are not counted.
- Database: `rowreads_scale`, with ticket 03's column and index applied (`prisma db update --db ... --no-advance-ref`), then `apps/api/scripts/backfill-screening-rejected.sql` and `vacuum analyze`. The `hiring` database was not touched.
- Statement counts leave out the connection ping, Prisma's marker checks and BullMQ's own connections, except where said.
- The scripts are scratch files outside the repo.

### Before, estimate, measured

"Before" and "Estimate" are copied from the review and were **not** measured again. "Measured" is all measured.

| Action | Before (review) | Estimate (review) | Measured |
|---|---|---|---|
| Company overview, admin | 8 queries, 10,600 rows, 8.2M index entries (M) | 3-4 queries, 250-700 rows | Overview route: 11 statements (2 for auth, 9 of its own), 357 rows, 47 index entries, 1.2 ms. Whole page: 3 API requests, 562 rows |
| Company overview, interviewer | 64,600 rows (M) | about 2,000 | Overview route: 1,809 rows, 15,246 index entries, 6.3 ms. Whole page: 3 requests, 2,014 rows |
| "Show all" New applications, per page | 5,330 rows, 600 ms (M) | 26-50 rows | Page 1: 199 rows, 0.8 ms. Page 2: 609 rows, 552 index entries, 2.6 ms. Page 10: 52 rows (30-day watermark), 724 rows (400-day) |
| Job Overview page load | 15 requests (M), 2,900 rows (E) | 5 requests, 345 rows or fewer | 3 requests, 317 rows, 6 index entries |
| Candidates page load | 19 requests (M), 4,760 rows (E) | 7 requests, 1,885 rows | 5 requests, 1,848 rows, 21,466 index entries |
| Open a candidate | 15 requests (M), 3,800 rows (E) | about 50 rows | 5 requests, 346-350 rows, 12 index entries. The detail route alone: 23-25 rows |
| Board re-read after a rating or move | 1,530 rows (M) | 634 with C2 | After a rating: 1,520 rows, 21,454 index entries (C2 was dropped). A move was not measured |
| Re-check, 120 applications, Layer 3 on | 1,215 statements (M) | about 370 | 373 statements, plus 25 and 385 on BullMQ's connections in two runs; 1 embed call (the 5 Requirement texts), no CV embedded again. Fake embedder |
| Idle queue, always-on API | 144k statements a day (M) | about 8k a day | 144k a day, unchanged (200 statements in 120 s). B4 was dropped |

Estimates the build did not meet:

- **Admin overview, query count.** It is 9 queries, not 3-4. The list and the count each look up the open Job ids (read once since this measurement).
- **"Show all".** A page can read more than it returns. At the 30-day watermark page 2 is a bitmap scan and a sort of the unseen Applications after the cursor (609 rows); at the 400-day watermark page 2 read 201 rows and page 10 read 724, as the review expected of later pages.
- **Open a candidate.** The 350 rows are the whole page: about 200 are the company list (Postgres reads the whole 201-row `companies` table), 100 are the edit-limit count on the Job, and about 25 are the candidate.

### The New applications cap at different watermarks

The overview route read 357 rows and 47 index entries at a 30-day and at a 400-day watermark, with the total at "99+" in both.

The 1-day watermark was measured later (2026-12-24, 22:00 UTC), after the open Job ids became one read. This run called the overview's service and repository directly, so it leaves out the route's 2 auth statements:

| Watermark | Overview's own statements | Rows | Index entries | Execution | New applications total |
|---|---|---|---|---|---|
| 1 day | 8 | 100 | 35 | 0.6 ms | 4 (of 13 submitted to open Jobs in that day) |
| 30 days | 8 | 341 | 35 | 1.0 ms | "99+" |
| 400 days | 8 | 341 | 35 | 0.8 ms | "99+" |

### Corrections

**A4, "about 10.9k index entries go away too", is wrong.** `company-1` has 9,984 Applications, the Job measured has 312.

- The app sends unnamed statements, so Postgres plans each with its values. The old `count(*)` then used the `job_id` index alone: 312 rows, no bitmap index entries.
- Under a forced generic plan the old count did intersect the `company_id` index (about 10,450 entries), and so did the new query with `LIMIT 100`. The cap would not have removed them.
- On today's schema neither plan intersects indexes: no bitmap index entries are read.

The part about rows holds: 312 rows to 100.

### Follow-ups for the owner (nothing was added or changed)

1. **Index on `applications (job_id, id)`.** Each Re-check chunk still reads all of the Job's Application rows through the `job_id` index and sorts them to take 50 (measured: 312 rows read). The index would likely fix it (not tried).
2. **The board's two marker reads** (missed must-haves and match scores) each intersect a `company_id` index and read about 10,600 index entries, about 21,000 per board read. It grows with the company, not the Job.
3. **Interviewer "Waiting for your rating"** intersects the Stage index with `applications_unseen_idx` and reads about 7,500 entries in each of its two queries.
4. **The open Job ids were read twice** on each overview. Done after this measurement: they are read once.

### Not verified

- Production timings, or anything on Neon or Cloud Run.
- A real embedder: the Re-check used a fake one.
- The board re-read after a move.
- The skeleton on a tab click (A1's trade-off).
