# Workers AI in production, and scoring inside requests

Status: ready-for-agent

From the grilling of 2026-12-30. The reasons and the rejected options are in [ADR-0010](../../docs/adr/0010-workers-ai-in-production-and-scoring-inside-requests.md).

## Problem Statement

Layer 3 (embedding match) is built, but production has no embedder, so it is off there. Switching it on would not be enough: scoring and Re-check run in a background worker, and the Cloud Run service gives CPU only while it handles a request. A score could stay on "Scoring…" with nobody told why.

## Solution

Production gets its vectors from Cloudflare Workers AI. An Application is scored during its submit, and Re-check is driven by the open page in small requests. The background queue is removed. When the daily free allowance runs out, the controls that need it are disabled with the reason, instead of failing.

## User Stories

1. As a recruiter, I want a new Application to have its match score as soon as it arrives, so that I never see one stuck on "Scoring…".
2. As an Applicant, I want my Application saved even when scoring fails or is slow, so that a side feature never costs me the Job.
3. As a recruiter, I want an Application that could not be scored to say so, so that I know to run a Re-check.
4. As a manager, I want Re-check to finish while I keep its page open, and to be told to keep it open.
5. As a manager who closed the page mid-run, I want the next Re-check to continue with what is left.
6. As a manager, I want Re-check disabled with the reason when today's scoring limit is reached, so that I don't press a button that can only fail.
7. As a manager on such a day, I want keyword checks to keep working, because they need no scoring service.
8. As an Applicant, I want to read how my CV is used and who processes it, before I send it.
9. As the owner, I want the API to refuse a half-finished embedder setup at start, so that Layer 3 is never off by accident.

## Decisions

### Settings

| Variable                                        | When                                              |
| ----------------------------------------------- | ------------------------------------------------- |
| `EMBEDDING_PROVIDER`                            | `ollama` or `cloudflare`. Unset: Layer 3 is off   |
| `EMBEDDING_MODEL`                               | Required with a provider                          |
| `EMBEDDING_BASE_URL`                            | Required with `ollama`, refused with `cloudflare` |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Required with `cloudflare`                        |

- Any embedding variable set without `EMBEDDING_PROVIDER` stops the start.
- The Cloudflare address is built in code from the account id, so production needs no base URL.
- Production uses the model `@cf/qwen/qwen3-embedding-0.6b`; development keeps `qwen3-embedding:0.6b`.

### The Cloudflare embedder

- `POST https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}` with `Authorization: Bearer {token}` and `{ "text": [...] }`.
- At most 32 texts per call. More are split into calls that run in parallel, and the vectors come back in input order.
- A `query` gets `REQUIREMENT_QUERY_INSTRUCTION` in front, exactly as in the Ollama class. `queries` and `instruction` are not used.
- The answer is `{ result: { data: number[][], shape }, success, errors }`. The checks are the Ollama class's: as many vectors as texts, all numbers, one length, never empty.
- The class scales every vector to length 1 itself. The scorer uses a dot product, and Cloudflare does not say whether its vectors are normalised.

| Answer                      | What happens                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------- |
| 3040, out of capacity       | One retry after a short wait, if there is time left                                     |
| 3036, daily limit           | No retry. The embedder is paused until the next 00:00 UTC and makes no calls until then |
| Anything else, or a timeout | `EmbedderError`, no retry                                                               |

- The pause is kept in memory. After a restart it is learned again from the first refused call, so no table is needed.
- `Embedder` gains `pausedUntil: Date | null`. It is always null for Ollama.

### Submit

- The Application is saved with a `pending` score row, as today. Then it is scored, and only then is the answer sent.
- Scoring gets 5 seconds in total, shared by all its embedder calls through one abort signal.
- A failure, a timeout or a pause ends as `not_scored / embedder_failed`. The database does not change.
- Nothing that happens in scoring can fail the submit.

### Re-check

- One request does one batch: it starts no new Application after about 2 seconds, and always does at least one.
- 2 seconds and not 5, because Next.js runs a browser's Server Actions one at a time (`apps/web/node_modules/next/dist/docs/app/guides/server-actions.md`, "Sequential dispatch on the client"). A longer batch would hold up a Save on the same page.
- The browser sends the cursor and the Requirements version it was working on. The API answers how many it did, the next cursor, the version, how many are left and whether it is done. A changed version restarts the cursor.
- The cursor ends a run while the embedder is down: each Application is tried once.
- Two runs at once are safe, because results are overwritten.
- While the embedder is paused, only keyword checks are counted and done. When none are left, the button is disabled and its tooltip says "Scoring limit reached for today. Try again tomorrow."
- A pause that starts mid-run ends it the same way: the button becomes disabled, and no error is shown.
- While running, the tooltip says "Keep this page open until it finishes." It replaces "You can keep working."
- A `pending` row counts as abandoned after 1 minute instead of 15.

### Logs and privacy

- Logs hold the status, Cloudflare's error code and message, the duration and the number of texts. Never CV text, a request body or the token.
- AI Gateway is not used.
- A `/privacy` page is linked from the apply form and the footer. Moved to later on 2026-12-30: `docs/feature-backlog.md`, "Legal pages".

## Testing

- Unit tests as in `.claude/rules/api.md`: the Cloudflare class with a fake `fetch`, the services with the in-memory repository and a fake `Embedder`.
- Use `pnpm check` while working. `pnpm e2e` runs only when pushing to `main`.
- The end-to-end embedder stand-in speaks Ollama's format, so that suite sets `EMBEDDING_PROVIDER=ollama`.
- The real model is tested by the owner in production (ticket 06). There are no users yet.

## Out of Scope

Layer 4, the Workers Paid plan, Cloud Tasks, automatic retries of a failed score, new cutoffs (unless ticket 06 shows they are needed), and showing one Member's Re-check to another.
