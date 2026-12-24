# 02: Fewer API requests per page

**What to build:** Opening a job page asks the API only for what that page shows: the job tabs and the Table/Board toggle stop prefetching, the job's form is requested at most once (not at all for the header when the Job is open), the company is taken from the company list the layout already has, and public careers and apply pages are cached for hours instead of minutes. See report A1, A6 and Minor.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] No `prefetch` prop on the job tabs or the view toggle; comments and `.claude/rules/web.md` say why
- [ ] One request for the job form per job page at most
- [ ] No separate company request where the company list already answers it, and every place that expired the company still expires what it feeds
- [ ] Public pages use the longer cache life, and every existing edit still expires them (`updateTag`)
- [ ] Request counts before and after are reported, or the report says they were not measured
