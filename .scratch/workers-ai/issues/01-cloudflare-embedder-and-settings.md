# 01: Cloudflare embedder and its settings

**What to build:** The API can take its vectors from Workers AI, chosen by `EMBEDDING_PROVIDER`. Spec: "Settings", "The Cloudflare embedder", "Logs and privacy". Story 9.

A new class beside `apps/api/src/embedding/ollama-embedder.ts`, picked in `create-embedder.ts`. `Embedder` gains `pausedUntil`, and `embed` accepts an abort signal (ticket 02 uses it).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Env tests: each provider with its complete set starts; every missing, extra or provider-less variable is refused with a message naming it; nothing set means Layer 3 is off
- [ ] Embedder tests with a fake `fetch`: address and headers, the `text` body, the query prefix, 33 texts sent as two calls with the order kept, blank texts skipped, vectors scaled to length 1
- [ ] Error tests: 3040 retried once, 3036 pauses until the next 00:00 UTC and the next call sends nothing, bad JSON, wrong vector count, timeout, an aborted signal
- [ ] No log line or error message contains the token or an input text
- [ ] The re-embed command stops with a clear message when the daily limit is reached
- [ ] `apps/e2e/setup/settings.ts` and the API audit's `measure.mjs` set `EMBEDDING_PROVIDER=ollama`
- [ ] `docs/environment.md`, `docs/references.md` and `.claude/rules/api/embedding-match.md` are updated
- [ ] The report tells the owner to add `EMBEDDING_PROVIDER=ollama` to `apps/api/.env`, or the API will not start
