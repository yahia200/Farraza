# 09: Re-check button ready after one request

**What to build:** The Re-check status carries the count of Applications needing a Re-check when no run is active, so the Settings tab asks once. Spec story 28.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Opening Settings makes one Re-check request
- [ ] The count is not computed on polls during a run, and the polling interval is unchanged
- [ ] After a run finishes or Requirements are saved, the button shows the fresh count
- [ ] Re-check tests cover status with and without a count
