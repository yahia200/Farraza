# 06: Count at most 100 Applications on job pages

**What to build:** Job pages answer "are Requirements locked?" without reading every Application of the Job. See report A4.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Both callers of the count (job detail and saving Requirements) read at most 100 rows
- [ ] Locked and unlocked behave as before at 99, 100 and more
- [ ] Measured on `rowreads_scale`, numbers reported
