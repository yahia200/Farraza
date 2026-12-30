# Production embeddings come from Cloudflare Workers AI, and scoring runs inside requests

Status: accepted (2026-12-30; built the same day, except the privacy notice, which waits in `docs/feature-backlog.md`; no live Workers AI call has been made yet)

Supersedes [ADR-0007](0007-background-work-on-bullmq-over-postgres.md). Settles the production embedding service that [ADR-0008](0008-embeddings-behind-an-embedder-interface-and-stored-as-real-arrays.md) left open. Spec: `.scratch/workers-ai/spec.md`.

Two decisions, taken together because the second decides whether the first ever finishes.

## 1. Workers AI is the production embedder

Production calls `@cf/qwen/qwen3-embedding-0.6b` over Cloudflare's REST API, through a new implementation of the `Embedder` interface. Development stays on Ollama with `qwen3-embedding:0.6b`. It is the same model, so the Strong and Weak cutoffs carry over, subject to a check: the two hosts may run it at different precision.

Since later on 2026-12-30 there are no cutoffs any more: the score only breaks ties in the Match rank (`.scratch/match-rank/spec.md`). The cutoffs named here are reasons of that moment; the choice stands.

Considered options:

- **`@cf/baai/bge-m3`** — rejected: the same price, but another model, so the cutoffs would need tuning again.
- **`@cf/google/embeddinggemma-2`** — rejected: about 7 times cheaper, but a CV already costs roughly one neuron of the 10,000 free each day, so there is nothing worth saving.
- **OpenAI `text-embedding-3-small`** — rejected: another model to tune for, and another company receiving CV text. The CV files are already in Cloudflare R2.
- **Cloudflare's OpenAI-compatible `/v1/embeddings`** — rejected in favour of `/ai/run/{model}`, whose schema for this model is published.
- **The `queries` and `instruction` fields** — rejected in favour of putting our own prefix on the text and sending it in `text`. How Cloudflare combines the instruction with the query is not documented, and the cutoffs were tuned with our exact prefix.

We start on the Workers Free plan. At the daily limit calls fail until 00:00 UTC, which also rules out a surprise bill.

## 2. Scoring runs inside requests, and there is no background queue

The Cloud Run service uses request-based billing, which gives an instance CPU only while it handles a request. This answers ADR-0007's open question: its worker stalls once the request that queued a job returns. So:

- **Submit** scores the Application after it is saved and before the answer is sent, within 5 seconds in total.
- **Re-check** is a loop in the open page: each request does a small batch and says where to continue.
- **BullMQ is removed**, with its queues, workers, startup check, health check and `QUEUE_DATABASE_URL`.

Considered options:

- **Instance-based billing, minimum instances 0** — no code change, but an idle instance can be stopped at any time, and idle time is billed.
- **Instance-based billing, minimum instances 1** — the most reliable, at about $47 a month by our own earlier estimate.
- **Cloud Tasks calling an internal route** — reliable and cheap, but a rework. It is the option to look at first if work ever has to outlive a request, such as Layer 4.
- **Keeping the queue as a fallback for failed submits** — rejected: its delayed retries need the same CPU that isn't there.

## Consequences

- An Applicant can wait up to 5 seconds longer. The real time on Workers AI has not been measured.
- A failed score is not retried on its own. The Application stays not scored until someone runs a Re-check.
- A Re-check stops when its page is closed, and continues with the next click. A second Member no longer sees a run that someone else started.
- CV text is sent to a second Cloudflare product. Cloudflare states that it does not train on it, and does not keep it for standard inference. AI Gateway stays off, because its logging and caching can store content. A privacy notice must be live before real Applicants are scored.
- Vectors made in development and production carry different model ids, so they are never compared.
- The API no longer depends on a second database connection to start.

## Not verified

The Workers AI pages do not state this model's vector length, whether its vectors are normalised, or what happens to text that is too long. The scorer uses a dot product, so our class scales the vectors to length 1 itself. Our chunks are about 50 tokens, far below the model's 8,192. The first live run has to confirm the length.

References, read on 2026-12-30:

- REST API and token permissions: https://developers.cloudflare.com/workers-ai/get-started/rest-api/
- The model and its schemas: https://developers.cloudflare.com/workers-ai/models/qwen3-embedding-0.6b/, `schema-input.json` and `schema-output.json` under the same address
- Prices and the free allocation: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Error codes: https://developers.cloudflare.com/workers-ai/platform/errors/
- Data usage: https://developers.cloudflare.com/workers-ai/platform/data-usage/
- Cloud Run billing: https://docs.cloud.google.com/run/docs/configuring/billing-settings
