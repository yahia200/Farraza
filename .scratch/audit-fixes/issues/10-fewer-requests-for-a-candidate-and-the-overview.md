# 10: Fewer requests for a Candidate and the overview

**What to build:** Opening a Candidate needs two API requests fewer, and Back to the overview needs one fewer while still showing fresh data. Findings A-48 and A-49, one commit each. Spec stories 38, 39, 40.

- **A-48.** The Application detail also carries the Job's Stages, its rating Criteria and the viewer's role, the way it already carries the viewer's id. The candidate page stops asking for the company list and the Job.
- **A-49.** On return, the overview replaces the current address with itself, query included and without scrolling, instead of refreshing the whole dashboard. This relies on behaviour read from Next.js's source, not its docs, so the comment and the web rules say to check it after each upgrade.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] API service tests: Stages, Criteria and role in the detail, for a recruiter and an interviewer
- [ ] Opening a Candidate from the board or table sends 2 requests, down from 4 (API log, before and after)
- [ ] An interviewer still sees no Move control
- [ ] A company, Job or Application the person can't see still ends in "not found"
- [ ] Back to the overview sends 2 requests, down from 3, and shows a colleague's change; the query and scroll position stay
- [ ] The API rules describe the longer detail, and the web rules describe the overview's return, in the same commits
- [ ] Request counts recorded below; if they differ from the expected ones, say so. The expected ones came from small test apps

**Release:** the API must be live before the web app. An older API does not send the Stages the new candidate page needs (ticket 17).
