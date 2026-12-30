# 06: Switch it on and test it in production

**What to do:** The owner turns Layer 3 on in production and tests the real model there. There are no users yet, so production is the test environment.

**Blocked by:** 01, 02, 03, 04

**Status:** ready-for-human

**Do not set these variables before ticket 01 is deployed.** Today's code would treat them as an Ollama server, and every new Application would end as "Not scored".

| Variable                | Value                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `EMBEDDING_PROVIDER`    | `cloudflare`                                                                           |
| `EMBEDDING_MODEL`       | `@cf/qwen/qwen3-embedding-0.6b`                                                        |
| `CLOUDFLARE_ACCOUNT_ID` | From the Workers AI page of the dashboard, "Use REST API"                              |
| `CLOUDFLARE_API_TOKEN`  | From the same page; needs Workers AI Read and Edit. Keep it in the host's secret store |

`EMBEDDING_BASE_URL` stays unset.

- [ ] A submit with a readable CV shows Strong, Related or Weak, not "Not scored"
- [ ] The extra wait on submit is written down here, for a normal and a long CV
- [ ] The stored vector length is written down here (1024 is expected from Ollama, but Cloudflare does not state it)
- [ ] A Re-check finishes with the page open
- [ ] The labels look right on CVs you know. If they don't, compare the two hosts on the synthetic set in `.scratch/embedding-eval/` before changing a cutoff. Suggested bars: the same text at least 0.99 similar, and at most 2% of labels changed
- [ ] The privacy page (ticket 05, moved to the backlog: "Legal pages") is live and legally checked before the first real Applicant
