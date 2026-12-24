# 11: Re-check counts once per run

**What to build:** A Re-check reads each Application about once instead of recounting the whole Job after every chunk, and the Settings tab's count reuses the Job it already has. See report B3.

**Blocked by:** 10

**Status:** ready-for-agent

- [ ] The total is counted when a run starts and again only if the Requirements version changes
- [ ] Progress never passes the total or stalls short of done
- [ ] Both the keyword-only and the embedding paths move forward by a cursor
- [ ] Changed queries are run against `rowreads_scale`
