---
description: Re-check, one short batch per request of the open page
paths:
  - "apps/api/src/recheck/**"
  - "apps/api/src/embedding-match/**"
---

# Re-check

A run is a chain of short requests from the open page. The API stores nothing about it, and nothing runs between requests: the API only gets CPU while it handles one (ADR-0010). Scoring a new Application happens inside its submit for the same reason (`embedding-match.md`).

Routes under `companies/:companySlug/jobs/:jobSlug/recheck` (`RecheckController`, `CompanyMemberGuard`, so a foreign tenant's Job is 404). The shapes are in `@repo/shared` `recheck-progress.ts`.

- `GET` → `{ count, paused }`. Membership is enough, like the Job `GET`.
- `POST` (200, `JobPolicy` `update` like the Requirements `PUT`, interviewers 403) does one batch. Body: `{ after, version }`, both null to start, then those of the answer before. It answers `{ done: false, processed, after, version, left }` or `{ done: true, processed, count, paused }`, so the last batch brings the fresh count.

One batch (`RecheckService.batch`):

- It takes the Applications still behind the Job's current version in id order from the cursor `after` (raw SQL in `RecheckRepository`, because the contract has no Application back-relations to File/CvText), `RECHECK_CHUNK_SIZE` (10) at a time, and writes their results.
- "Readable CV" is the join of `countNeeding` to `files` and `cv_texts`. `PipelineRepository.findCvStates` reads the status of the same row for the board's Match rank and its "Re-check needed", so change both together (`pipeline.repository.spec.ts` compares the two).
- The keyword result it writes comes from `checkRequirements` in `@repo/shared`, the same call as in a submit.
- It starts no new Application after `RECHECK_BATCH_MS` (2 s), but always does at least one. The Application under way is finished.
- The embedder gets at most 5 s per Application, all its calls together (`RECHECK_SCORING_MS`, one abort signal); then that one ends `embedder_failed`. Each scoring embeds the CV again, because its vectors are not stored (ADR-0011); the keyword result is written before that, so it is up to date also when the embedder is down. So with a hanging embedder one request takes at most about 7 s plus its database calls, which nothing cuts off, and a Save on the same page waits as long.
- The cursor counts only for its own version. After an edit the walk starts over, also when the edit landed during the batch, so a run ends with everything on the latest version.
- Each Application is tried once per run and version. That is what ends a run while the embedder is down: `embedder_failed` still needs scoring.
- Finished Applications leave the selection, so a run that was cut off is continued by the next one.
- Two runs at once (two Members, two tabs), or a run beside a Requirements edit or a submit, do some work twice and do no harm. The writes carry the conditions: a result or score of a newer Requirements version is never replaced, nor a score by an embedder failure on the same version (`RecheckRepository.saveResult`, `EmbeddingMatchRepository.saveScore`). A skipped write still counts as processed and moves the cursor, and the counts read the row that stayed.
- An Application that falls behind below the cursor mid-run (one moved out of Rejected, say) is left for the next Re-check. The final count shows it.

**Paused** (`EmbeddingMatchService.paused`, the embedder's daily limit): only the keyword step is counted and done, and no score is tried. It is asked per Application, because a pause can start mid-batch. `paused` is true only when Layer 3 is on and the Job has Requirements. It is known in memory by the instance that was refused, so another instance learns it from its own first refused call.

Specs: `recheck.service.spec.ts` (fake repository) and `recheck.repository.spec.ts` (the condition of the write); the other SQL is covered by the end-to-end tests (`background-work.spec.ts`, `races.spec.ts`).

**For a manual run.** A CV under 100 characters is `unreadable`, so test CVs need a few lines. The public submit is throttled at 5 per 10 minutes per visitor, so more than five Applications have to wait or need an API restart (the counts are in memory). The candidate pages are cached (`use cache: private`), so the web app drops that cache when a run ends (`refreshCandidates`, `web/job-settings.md`).
