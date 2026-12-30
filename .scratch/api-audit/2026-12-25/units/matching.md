# matching

Paths: `api/` is `apps/api/src/`, `web/` is `apps/web/`. Statement counts for the two GETs are from `baseline.json`; the others are traced in the code. BullMQ's own statements are not counted, except as "queue calls".

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Open Settings (this unit's part) | 1 (`GET .../recheck/status`, from the browser through a Server Action on every mount), beside the page's own Job and form reads | 5 when idle: session, company + membership, Job + stages, Requirements version, count | 1 queue call, 2 when a finished run exists (`getJob`, `getState`) | `web/components/dashboard/jobs/settings/recheck-control.tsx:75`, `web/app/actions/jobs.ts:355`, `api/recheck/recheck.service.ts:105`. The count is one statement, 734 rows and 1,406 buffers for 312 Applications, about 1 ms |
| Save Requirements | 1 `PUT`, then the Settings page is rendered again (`revalidatePath`) and the Re-check control remounts: 1 more status request | 6: session, membership, Job + stages, latest version, up to 100 Application ids, `INSERT` | none | `web/app/actions/jobs.ts:289-323`, `api/jobs/jobs.service.ts:213-245`. Candidate 1 |
| Start a Re-check | 1 `POST` | 5: session, membership, Job + stages, latest version, count | up to 5 queue calls (`getJob`, `getState`, `remove`, `add`, `getState`) | `api/recheck/recheck.service.ts:72-102`. One run per Job through the stable jobId |
| While it runs | 1 status request about every 1.5 s | 3 (no count while running) | 2 queue calls | `recheck-control.tsx:94-134`, `recheck.service.ts:105-112`. Interval already decided: A-09 |
| Run ends | 0 from `refreshCandidates` itself (`revalidatePath` only) | 0 | none | `recheck-control.tsx:123`, `web/app/actions/jobs.ts:376` |
| Job `recheck`, keywords only | - | per run: 1 full Requirements read, 1 count. Per chunk of 50: 1 version read, 1 selection. Per Application: 1 upsert | 1 progress write per chunk | `recheck.service.ts:125-197`, `recheck.repository.ts:83`, `:210` |
| Job `recheck`, Layer 3 on | - | the above, plus per Application: chunk vectors read, score upsert; and a delete + insert transaction only when the CV has to be embedded | 1 embedder call per run for the Requirements, 1 per CV without current vectors, 60 s limit each | `recheck.service.ts:178-183`, `api/embedding-match/embedding-match.service.ts:83-116`. Candidate 2 |
| Job `match-scoring` (after a submit) | - | Requirements, CV file, CV text, Requirement vectors, chunk vectors, chunk replace, score upsert | 1 embedder call for the CV, 1 more for the first Application of a version | `match-scoring.processor.ts:35`, 5 tries, row stays `pending` between them |
| `GET .../recheck` | not called by the web app (A-06) | 5 | none | `recheck.controller.ts:16` |
| Command `reembed` | - | 1 count, then 1 selection per chunk of 50, both over every company's `application_match_scores`; per Application 1 or 2 deletes and the scoring statements | 1 probe, then the scoring calls | `reembed.service.ts:67`. By hand only, crosses companies on purpose |

## Candidates

### Saving Requirements from a page opened earlier silently removes what a colleague added
- Where: `apps/api/src/jobs/jobs.service.ts:221-237`, `packages/shared/src/jobs.ts:68`, `apps/web/app/actions/jobs.ts:289-304`, `apps/web/components/dashboard/jobs/settings/requirements-editor.tsx:77-79,118`
- Claim: The save sends the whole list without the version it was edited from, and the API numbers it "latest + 1" from a version it reads itself. So when two managers have the Job's Settings open, the second one to save replaces the first one's change, gets "Settings saved", and nobody is told.
- Evidence: Measured, by running the built `JobsService` with an in-memory repository. Steps: v1 is "Postgres"; A and B both open the page; B adds TypeScript and saves (v2: "Postgres, TypeScript"); A adds Docker and saves. A is answered version 3, "Postgres, Docker". TypeScript is gone from the current list. The 409 "Someone else just changed the requirements" only fires when both requests read the same latest version, a window of milliseconds. The page widens the gap: `getJob` is `'use cache: private'` with the default profile, so it can show a list up to 5 minutes old before anyone starts typing (`apps/web/lib/dal.ts:212`, `apps/web/node_modules/next/dist/docs/app/api-reference/functions/cacheLife.md`, "stale"). `.claude/rules/api.md` ("Concurrency") lists the lists where last-write-wins was chosen (highlighted questions, rating Criteria, Screening rules); Requirements is not one of them, and the service comment says such saves are "not silently overwritten". The old list stays in `job_requirement_versions`, but no page shows it. The next Re-check then marks everyone against the shorter list.
- Change: Send the version the editor started from (it already holds it as `version`) and answer the existing 409 when it is not the latest: one field in `saveRequirementsSchema`, one comparison in `saveRequirements`, one argument in the action. Watch one thing: on a 409 the action calls `revalidatePath`, the new version changes the editor's `key`, and the remount drops the draft. That is rare today and would become the normal conflict path, so keep the draft on screen (do not revalidate on this 409) and let the message ask the manager to reload.

### A Re-check while the embedder is down wipes the scores the Job already had, and reports success
- Where: `apps/api/src/recheck/recheck.service.ts:178-183`, `apps/api/src/embedding-match/embedding-match.service.ts:105-110`, `apps/api/src/embedding-match/embedding-match.repository.ts:124-148`, `apps/api/src/embedding/ollama-embedder.ts:39`, `apps/web/components/dashboard/jobs/settings/recheck-control.tsx:113-121`
- Claim: After a Requirements edit, a Re-check calls the scorer without `retryable`, so the first embedder failure writes "not scored" over each Application's earlier score, for every Application, with no retry. A restart of the embedder lasting seconds is enough to empty the whole Job's topic match and "Sort by score", and the manager sees "Re-check finished".
- Evidence: Measured, by running the built `RecheckService` and `EmbeddingMatchService` with in-memory repositories and an embedder that refuses connections: 100 Applications scored on version 1, Requirements on version 2. Before: 100 scored. After: 0 scored, 100 `not_scored / embedder_failed`, `score: null`, 100 embedder calls, and the job returns `{ processed: 100 }`, so it is completed, not failed. Traced: the CVs' vectors were all current; only the new Requirement texts needed embedding, and because that failure is not remembered every Application tries it again. If the embedder hangs instead of refusing, each try waits the 60 s timeout, so 100 Applications hold the run for about 100 minutes; the button stays disabled, and as the worker runs one job at a time (`recheck.processor.ts:12`, BullMQ default `concurrency: 1`), every other company's Re-check waits behind it. The other two callers already avoid this: the submit queue retries for 2.5 minutes, and `reembed.service.ts:117-120` passes `retryable: true` precisely so a failure "must leave the Application's previous result alone".
- Limits: Layer 3 is off in production today (`docs/project-status.md:40`), so this bites when an embedder is set. Clicking Re-check again after recovery restores the scores. That a run ends while the embedder is down is deliberate and pinned by `recheck.service.spec.ts:654`, but that test starts from Applications with no score; overwriting an existing one is not discussed in the spec or the tickets.
- Change: Pass `retryable: true` from `run`, and after the first `embedder_failed` stop scoring for the rest of the run while still writing the keyword results; then throw at the end, so BullMQ's 3 attempts apply and a lasting outage shows the existing "Re-check stopped early" message. Old scores stay, still count as behind, and are found by the next click. Cost: the spec above and the Re-check notes in `.claude/rules/api.md` change, and a `pending` row older than 15 minutes keeps reading "Scoring…" instead of "the scoring service failed" until a run succeeds.

### Settings asks for the Re-check status even when the Job has no Requirements
- Where: `apps/web/components/dashboard/jobs/settings/recheck-control.tsx:75-92`, `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/settings/page.tsx:83-87`, `apps/api/src/recheck/recheck.service.ts:105-109,215-218`
- Claim: Every visit to the Settings tab makes one API request to learn how many Candidates need a Re-check. For a Job that never had Requirements the answer is always "idle, 0", and the page already knows it (`job.requirementsVersion` is 0).
- Evidence: Traced. The request runs on every mount, with no condition. With no version `countNow` returns 0, and no run can exist, because `start` queues nothing when the count is 0 (`recheck.service.ts:91`) and versions are never deleted. It costs 1 API request, 1 web function call and 4 statements (session, membership, Job, version) per visit. The limits audit suggested this skip (`.scratch/limits-audit/04-overview-background.md`, optimisation 3); ticket 09 built the other half (one request instead of two) and does not mention this one.
- Change: Pass whether the Job has a version to `RecheckControl`; without one, start from `{ state: 'idle', lastRun: null, count: 0 }` and skip the first read. The first save changes the control's `key`, so it remounts and asks as it does now. About five lines. The saving is only for Jobs without Requirements.

## Checked and left alone

- **A-02, new evidence.** The index the ledger suggests was tried: `CREATE INDEX ON applications (job_id, id)` plus `ANALYZE` in a rolled-back transaction. Postgres did not use it. Before and after, the chunk statement read `applications` through `applications_unseen_idx_…` (index only, 312 entries, 140 buffers) and still sorted to take 50. Warm, the whole statement took 2.6 ms. So that index would not fix A-02, and there is little to fix at this size.
- **A killed run is not stuck.** A job left `active` by a killed process is marked on one stalled check and put back on the next (`move_stalled_jobs_to_wait` in BullMQ 6.9.0), so 30 to 60 s with CPU; a second stall fails it, and then the button works again. What happens without CPU is A-01.
- **Two scorers on one Application** (a slow submit job and a Re-check): the older version can be written last, but its version number is behind, so the next count finds it.
- **Double click or two managers on Re-check:** the jobId allows one run. At worst the second click removes and re-adds a run that had not started.
- **One Application at a time in a run** (1 to 3 statements each): about 100 to 300 round trips for a normal Job, in the background.
- **Other browsers after a run:** only the tab that saw the run end refreshes the board. Elsewhere the old markers can show for up to 5 minutes (the default client cache).
- **Old `requirement_embeddings` versions** are never read again and never deleted, but at most 10 rows a version, only for versions that were scored, and edits stop at 100 Applications.
- **Finished jobs:** one row per Job is kept for "last run"; scoring jobs are removed; the event log is trimmed at 10,000 rows a queue.

## Files

| File | Read | Result |
|---|---|---|
| apps/api/src/embedding-match/embedding-match.module.ts | in full | nothing |
| apps/api/src/embedding-match/embedding-match.repository.ts | in full | A Re-check while the embedder is down wipes the scores the Job already had, and reports success |
| apps/api/src/embedding-match/embedding-match.service.ts | in full | A Re-check while the embedder is down wipes the scores the Job already had, and reports success |
| apps/api/src/embedding-match/embedding-match.ts | in full | nothing |
| apps/api/src/embedding-match/match-scoring.constants.ts | in full | nothing |
| apps/api/src/embedding-match/match-scoring.processor.ts | in full | nothing |
| apps/api/src/embedding-match/match-scoring.queue.ts | in full | nothing |
| apps/api/src/embedding-match/reembed.main.ts | in full | nothing |
| apps/api/src/embedding-match/reembed.repository.ts | in full | nothing |
| apps/api/src/embedding-match/reembed.service.ts | in full | nothing |
| apps/api/src/embedding/create-embedder.ts | in full | nothing |
| apps/api/src/embedding/embedder.ts | in full | nothing |
| apps/api/src/embedding/embedding.module.ts | in full | nothing |
| apps/api/src/embedding/ollama-embedder.ts | in full | A Re-check while the embedder is down wipes the scores the Job already had, and reports success |
| apps/api/src/recheck/recheck.constants.ts | in full | nothing |
| apps/api/src/recheck/recheck.controller.ts | in full | nothing |
| apps/api/src/recheck/recheck.module.ts | in full | nothing |
| apps/api/src/recheck/recheck.processor.ts | in full | A Re-check while the embedder is down wipes the scores the Job already had, and reports success |
| apps/api/src/recheck/recheck.repository.ts | in full | nothing |
| apps/api/src/recheck/recheck.service.ts | in full | A Re-check while the embedder is down wipes the scores the Job already had, and reports success; Settings asks for the Re-check status even when the Job has no Requirements |
| apps/web/components/dashboard/jobs/settings/recheck-control.tsx | in full | A Re-check while the embedder is down wipes the scores the Job already had, and reports success; Settings asks for the Re-check status even when the Job has no Requirements |
| apps/web/components/dashboard/jobs/settings/requirements-editor.tsx | in full | Saving Requirements from a page opened earlier silently removes what a colleague added |
| packages/shared/src/embedding-match-display.ts | in full | nothing |
| packages/shared/src/embedding-match.ts | in full | nothing |
| packages/shared/src/recheck-progress.ts | in full | nothing |
| packages/shared/src/requirement-edit-limit.ts | in full | nothing |
| packages/shared/src/requirement-editor.ts | in full | nothing |
| packages/shared/src/requirements.ts | in full | nothing |
