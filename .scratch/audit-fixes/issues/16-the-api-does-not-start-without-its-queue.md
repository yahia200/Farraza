# 16: The API doesn't start without its queue

**What to build:** An API instance that can't reach the queue when it starts stops, so the host starts a new one. Today it keeps running, and Re-checks and match scoring stop silently for good. Finding A-32. Spec story 35.

At startup the API waits until both queues (Re-check and match scoring) and both of their workers are connected. A failure stops the boot. The accepted cost: the API does not start while the queue's database is down.

The health check may hold its own handle on the Re-check queue. Check whether it is a separate connection. The startup probe already asks it, so it is not one of the four.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] API tests: startup fails when any one of the two queues and two workers fails, and passes when all are ready
- [ ] Local check: the API exits with a clear error when the queue's database is stopped, and the next start works once it is back; results recorded below
- [ ] It works with Layer 3 off, as in production
- [ ] The re-embed command, which registers no queue, still runs
- [ ] ADR-0007 has a short note that startup waits for the queue, in the same commit
