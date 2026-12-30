# matching

## Flows

"Baseline" is a count from `baseline.json`; "traced" is read from the code. Queue statements run on BullMQ's own connection and are listed apart.

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Open Settings (first visit) | 5: users/me, companies, job, form, `recheck/status` | job 5, form 5, status 5 (baseline) | Queue: 1 `getJob`, plus 1 `getState` if a run is on record | `settings/page.tsx:41`, `recheck-control.tsx:79`. The status answer carries the count, so there is one Re-check request |
| Save Requirements | 1 PUT, then up to 5 as the revalidated page renders again and the control remounts on the new version | PUT 6: session, company, job, latest version, ids up to 100, insert (traced) | none | `app/actions/jobs.ts:301,321`, `jobs.service.ts:213`. Two savers: UNIQUE (`job_id`, `version`) gives the loser a 409 |
| `POST .../recheck` | 1 | 5: session, company, job, version, count (traced) | Queue: `getJob`, `getState`, `remove`, `add`, `getState` | `recheck.service.ts:72`. The stable jobId makes a second `add` a no-op |
| Poll while running | 1 every 1.5 s | 3: session, company, job (traced) | Queue: `getJob`, `getState` | `recheck-control.tsx:16`; no count during a run. Known: A-09 |
| Run ends | 1 action (`refreshCandidates`), no API request of its own | - | - | `recheck-control.tsx:123` |
| Re-check worker, keyword step only | 0 | Per run: list, count, last version check and empty chunk. Per 50 Applications: 2 and a progress write. Per Application: 1 upsert | none | `recheck.service.ts:125`, `recheck.repository.ts:210` |
| Re-check worker, Layer 3 on, CV vectors current | 0 | Per Application: 3 (keyword upsert, chunk vectors, score upsert) | Embedder: 1 for the whole run (the Requirement texts) | `embedding-match.service.ts:44`. The row-reads pass measured 373 statements for 120 Applications |
| `match-scoring` worker, one Application after a submit | 0 | About 9 (traced): Requirements, file, CV text, Requirement vectors, chunk vectors, delete and insert in one transaction, score upsert; 2 more when it embeds the Requirements | Embedder: 1 or 2 | `match-scoring.processor.ts:35`; 5 tries over about 2.5 minutes; the row stays `pending` between tries |
| Re-embed command, by hand | 0 | 1 count, 1 read per 50, then a delete and a scoring per Application | Embedder: 1 probe, then per Application | `reembed.service.ts:67`. Reads all companies on purpose |

## Candidates

### A Re-check during an embedder outage replaces good match scores with "Not scored", and a hung embedder holds the queue for up to a minute per Application
- Where: `apps/api/src/recheck/recheck.service.ts:179` (calls `score` without `retryable`), `apps/api/src/embedding-match/embedding-match.service.ts:86,93,108-109`, `apps/api/src/embedding/ollama-embedder.ts:39,100` (60 s timeout), `apps/api/src/recheck/recheck.processor.ts:12` (default concurrency, 1)
- Claim: when a manager edits the Requirements and clicks Re-check while the embedder is down, every Application's earlier score is overwritten with `not_scored / embedder_failed`, so the board loses its match order until someone clicks again after the embedder is back. If the embedder accepts connections but does not answer, each Application also waits the full 60 s, about 100 minutes for 100 Applications, and every other company's Re-check waits behind it.
- Applies when: Layer 3 is on. ADR-0008 says the production embedder is still undecided, so today this is a development setup; it matters from the day Layer 3 is switched on.
- Evidence: Measured on the built services (`RecheckService`, `EmbeddingMatchService`, `OllamaEmbedder`) with in-memory repositories and a local HTTP server that never answers. The timeout was set to 100 ms to keep the run short; the 60 s figures below are that result scaled.
  - 100 Applications scored at version 1, Requirements now at version 2, CV vectors current, so one successful embed call would have been enough.
  - Result: 100 embed requests, one per Application, 10,988 ms at the 100 ms timeout. After: 100 of 100 `not_scored / embedder_failed`, 0 `scored`.
  - Progress was reported only at 50 and 100, so at 60 s the bar would sit at 0 for about 50 minutes with the button disabled.
  - Why it repeats: `run.requirementVectors` is set only on success (`:93`), so each Application asks for the same Requirement vectors again.
  - Traced: the board sends `matchScore` only for a `scored` row (`apps/api/src/pipeline/pipeline.service.ts:238`). The run still completes, so the manager sees "Re-check finished" (`recheck-control.tsx:120`). BullMQ's worker default is `concurrency: 1` (`apps/api/node_modules/bullmq/dist/esm/classes/worker.js:40`).
- Already known in part: `.scratch/limits-audit/04-overview-background.md:48` noted the 60 s per applicant and left it as "not worth changing for a dev-only setup". It is not in the ledger, and the overwriting of earlier scores was not noted. `.claude/rules/api.md` describes "every row ends `embedder_failed`" as the intended end of such a run, so the owner may prefer it.
- Change: pass `retryable: true`, as the re-embed command already does for this reason (`reembed.service.ts:117-120`), and skip the scoring step for the rest of the run after three embedder failures in a row. A row left alone is still behind the version, missing, stale or failed, so the next Re-check selects it again. Three in a row, not one, because a single CV the embedder refuses (HTTP 400, `truncate: false`) also raises `EmbedderError` and must not stop everyone after it.
  - Cost: a few lines in `run`, and the spec at `recheck.service.spec.ts:654` changes, because it expects the failed rows.
  - Risk: an Application with no score row, whose CV always fails, no longer gets a "Not scored" reason from a Re-check. The scoring job after a submit still writes one.

## Checked and left alone

- **A-02, new information.** I tried the suggested index, `applications (job_id, id)`, in a rolled-back transaction with the keyword-only chunk query on a 312-Application Job. The planner did not use it: same plan and 1,472 buffers with it, against 1,475 without, still sorting 140 matching rows to return 50. The index alone does not fix A-02. The warm time was 1.8 ms, so it does not matter at normal size.
- **Leaving Settings during a run.** Polling stops, so `refreshCandidates` does not run, and a board opened mid-run can show the old markers for up to 5 minutes (the default `stale` time of `use cache: private`) or until a reload. Every other board read has the same limit for colleagues' changes.
- **Killed jobs.** BullMQ reclaims an active job in two passes, 30 s apart, once its lock has expired, so a run should not read "running" for ever while a worker has CPU. This is from its SQL, not a test. Without CPU it is A-01.
- **Two Re-check clicks at once.** The stable jobId leaves one run. The slower click can remove the other's still-waiting job and add its own, with the same result.
- **An edit during a scoring job.** The job can store a score for the older version. The row is then behind, so the count shows it and the next Re-check fixes it.
- **Requirement vectors of old versions** are never deleted: at most 10 vectors for each version that was scored, and edits stop at 100 Applications.
- **One upsert per Application in a run.** About 100 to 300 short statements at normal size, in the background, less than one poll interval on a nearby database (estimate).

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/embedding-match/embedding-match.module.ts` | in full | nothing |
| `apps/api/src/embedding-match/embedding-match.repository.ts` | in full | nothing |
| `apps/api/src/embedding-match/embedding-match.service.ts` | in full | A Re-check during an embedder outage |
| `apps/api/src/embedding-match/embedding-match.ts` | in full | nothing |
| `apps/api/src/embedding-match/match-scoring.constants.ts` | in full | nothing |
| `apps/api/src/embedding-match/match-scoring.processor.ts` | in full | nothing |
| `apps/api/src/embedding-match/match-scoring.queue.ts` | in full | nothing |
| `apps/api/src/embedding-match/reembed.main.ts` | in full | nothing |
| `apps/api/src/embedding-match/reembed.repository.ts` | in full | nothing |
| `apps/api/src/embedding-match/reembed.service.ts` | in full | nothing |
| `apps/api/src/embedding/create-embedder.ts` | in full | nothing |
| `apps/api/src/embedding/embedder.ts` | in full | nothing |
| `apps/api/src/embedding/embedding.module.ts` | in full | nothing |
| `apps/api/src/embedding/ollama-embedder.ts` | in full | A Re-check during an embedder outage |
| `apps/api/src/recheck/recheck.constants.ts` | in full | nothing |
| `apps/api/src/recheck/recheck.controller.ts` | in full | nothing new (A-06) |
| `apps/api/src/recheck/recheck.module.ts` | in full | nothing |
| `apps/api/src/recheck/recheck.processor.ts` | in full | A Re-check during an embedder outage |
| `apps/api/src/recheck/recheck.repository.ts` | in full | nothing new (A-02) |
| `apps/api/src/recheck/recheck.service.ts` | in full | A Re-check during an embedder outage |
| `apps/web/components/dashboard/jobs/settings/recheck-control.tsx` | in full | nothing |
| `apps/web/components/dashboard/jobs/settings/requirements-editor.tsx` | in full | nothing |
| `packages/shared/src/embedding-match-display.ts` | in full | nothing |
| `packages/shared/src/embedding-match.ts` | in full | nothing |
| `packages/shared/src/recheck-progress.ts` | in full | nothing |
| `packages/shared/src/requirement-edit-limit.ts` | in full | nothing |
| `packages/shared/src/requirement-editor.ts` | in full | nothing |
| `packages/shared/src/requirements.ts` | in full | nothing |
