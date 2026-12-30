# 06: Switch it on and test it in production

**What to do:** The owner turns Layer 3 on in production and tests the real model there. There are no users yet, so production is the test environment.

**Blocked by:** 01, 02, 03, 04

**Status:** ready-for-human

**Do not set these variables before ticket 01 is deployed.** Today's code would treat them as an Ollama server, and no new Application would get a score.

| Variable                | Value                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `EMBEDDING_PROVIDER`    | `cloudflare`                                                                           |
| `EMBEDDING_MODEL`       | `@cf/qwen/qwen3-embedding-0.6b`                                                        |
| `CLOUDFLARE_ACCOUNT_ID` | From the Workers AI page of the dashboard, "Use REST API"                              |
| `CLOUDFLARE_API_TOKEN`  | From the same page; needs Workers AI Read and Edit. Keep it in the host's secret store |

`EMBEDDING_BASE_URL` stays unset.

- [ ] A submit with a readable CV is scored. Check it in a Job whose Requirements have no keywords: there an Application has a Match rank only when it has a score, and "–" means that it has none (corrected on 2026-12-30: the labels are gone, `.scratch/match-rank/spec.md`)
- [ ] The extra wait on submit is written down here, for a normal and a long CV
- [ ] The stored vector length is written down here (1024 is expected from Ollama, but Cloudflare does not state it)
- [ ] A Re-check finishes with the page open
- [ ] In that Job, the order of the Match ranks looks right on CVs you know. If it doesn't, compare the two hosts on the synthetic set in `.scratch/embedding-eval/`. Suggested bar: the same text at least 0.99 similar
- [ ] The privacy page (ticket 05, moved to the backlog: "Legal pages") is live and legally checked before the first real Applicant
