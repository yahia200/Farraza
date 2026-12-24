# 10: Faster file checks at submit

**What to build:** At submit, an Applicant's files are checked in parallel. Where the storage library types and provider documentation confirm that a ranged read reports the total size, that read replaces the separate metadata call. Spec stories 14, 15.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The documentation check is recorded in this ticket with its references; if it cannot confirm, both calls stay and only parallelism is added
- [ ] Files are checked in parallel and errors keep the same order
- [ ] Missing object, size mismatch and wrong format give the same messages as before
- [ ] Application tests cover those cases and several files at once
