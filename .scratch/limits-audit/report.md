# Limits and optimisation audit

Done 2026-12-25 on `staging` by five parallel sub-agents, one per part of the app. **No source code was changed.** Nothing was run or measured: everything comes from reading the code, and request counts for writes are counted, not observed.

Sized for: a few open jobs, about 100 applicants per job, 1-5 HR members. Priorities: database reads, page speed, API requests (billed per request). Keep things conventional.

## Verdict

Most limits are sensible. One default is clearly too big (long answer). The best savings are a few small request cuts. One possible reliability problem (re-check with scale to zero) matters more than any limit.

## Check first (possible bugs, both untested)

| # | What | Why it might break | How to check |
|---|---|---|---|
| A | A re-check may stall in production (`apps/api/src/recheck/recheck.service.ts:91`) | Cloud Run gives no CPU between requests, so the queued job may only advance while the Settings tab is polling, although the UI says you can keep working. Scoring at submit is similar if Layer 3 is on | Start a re-check on production, leave the tab for 2 minutes, come back |
| B | Video and audio may stop playing after 5 minutes (`apps/api/src/storage/storage.ts:29`) | The player streams from a signed link that lasts 300 s | Open a video, wait 6 minutes, seek |

## Defaults to change

| # | What | Now | Suggested | Effect on existing data | Verdict |
|---|---|---|---|---|---|
| 1 | Long-answer default (`apps/web/components/dashboard/jobs/form-builder/field-types.ts:65`) | 5,000 | 1,500 | None: only new questions | Do it |
| 2 | Suggested size for document files (`packages/shared/src/files.ts:103`) | 10 MB | 5 MB, same as the CV | Saved questions keep 10 MB | Worth it |
| 3 | Stored CV text (`packages/shared/src/cv-text.ts:24`) | 50,000 chars | 20,000 | Only new very long CVs are cut; keywords past the cut are missed | Optional |
| 4 | Largest file a recruiter may allow (`packages/shared/src/files.ts:96`) | 200 MB | 100 MB | A draft above 100 could not be saved until lowered | Only if long videos don't matter |

**Long-answer cap (10,000, `packages/shared/src/form-fields.ts:68`): leave it.** Lowering it would block re-saving any form set higher. Parts 1 and 3 disagreed on the default (1,000 or 1,500); 1,500 is what the app's own preset uses.

Minor, take or leave: Google login start has no limit of its own (part 5); queue event log 10,000 rows and pool size 10 (part 4); logo upload 900 KB (part 5).

## Optimisations, in the order I would do them

| # | Change | Saves | Effort | Trade-off | Part |
|---|---|---|---|---|---|
| 1 | Signed-out visitors: skip `/api/users/me` when there is no session cookie (`apps/web/lib/dal.ts:62`) | 1 request, maybe a cold start, per anonymous landing view | S | None found | 5 |
| 2 | Send the picker's questions with the board instead of a second `getJobForm` call (`candidates/layout.tsx:56`) | 1 request and about 5 statements on every candidates load, and after every move, rating and note | S | Board reads the published form even with no highlights | 3 |
| 3 | Don't save on every rating click: batch, or add a Save button (`rating-control.tsx:67`) | Each click is about 7 requests; 6 clicks go from about 42 to 7 | S-M | A batch must be flushed when the sheet closes | 3 |
| 4 | Return the viewer's id with the application detail (`candidate-detail.tsx:46`) | 1 of 5 requests per opened candidate | S | Slightly wider response | 5 |
| 5 | Overview: skip counts when a list is not full, read open jobs once (`apps/api/src/overview/overview.service.ts`) | About 8 statements to 3-4 | S | Some reads run in sequence; spec fake changes | 4 |
| 6 | Re-check count and status in one request (`recheck-control.tsx:100`) | 1 request per Settings visit | S | None of note | 3, 4 |
| 7 | At submit, one bucket call per file instead of two, files in parallel (`apps/api/src/applications/applications.service.ts:366`) | Example of 3 files: 6 sequential calls to 3 parallel | S | R2's `ContentRange` needs checking | 2 |

Not recommended now: slower re-check polling (the polls may be what keeps the run going, see A), new indexes, paging the board.

Known and unchanged: abandoned uploads are never deleted (`docs/db-schema.md` §9).

## Open questions

1. Is Layer 3 (`EMBEDDING_BASE_URL`) set in production? It decides whether A also affects scoring at submit.
2. Will applicants write cover letters in a long-answer box? If so, use 2,000 for change 1.
3. Will applicants send long video or audio? It decides change 4 and how much B matters.
4. Requirements lock at 100 applications (`packages/shared/src/requirement-edit-limit.ts:6`), which is your typical busiest job. Is that intended?

## Parts

- [Forms and field limits](01-forms-and-field-limits.md)
- [Public apply, uploads and storage](02-apply-uploads-storage.md)
- [Jobs, candidates and pipeline](03-jobs-candidates-pipeline.md)
- [Overview and background work](04-overview-background.md)
- [Auth, companies and app shell](05-auth-companies-shell.md)
