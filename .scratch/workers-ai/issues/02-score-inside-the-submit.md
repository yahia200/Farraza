# 02: Score inside the submit

**What to build:** An Application is scored before its submit is answered. Spec: "Submit". Stories 1, 2, 3.

`ApplicationsService.submit` calls `EmbeddingMatchService.score` after the save, where it queues a job today. The `match-scoring` queue, its worker, constants and specs are deleted. `QueueStartup` waits for the Re-check queue only, until ticket 04 removes it.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Tests: a submit with a working embedder stores `scored`; a failing, slow or paused one stores `not_scored / embedder_failed`; the Applicant gets the same answer in every case
- [x] Test: a database error while scoring is logged and does not fail the submit
- [x] Test: the 5 seconds cover the whole scoring, not each call
- [x] A duplicate or refused submit never calls the embedder
- [x] A `pending` row counts as abandoned after 1 minute
- [x] The first submit after a cold Ollama start in development may be "not scored"; this is written in the guide
- [x] The end-to-end tests that wait for a queued score are updated, including the one about an embedder that fails (type-checked and linted, not run: `pnpm e2e` only runs before a push to `main`)
- [x] `.claude/rules/api/embedding-match.md` describes the new flow
