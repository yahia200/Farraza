# 01: Load only the names the screens need

**What to build:** Candidate detail, member lists and the overview lists stop loading columns nobody shows. No password hash or email of a note author or rater is read into API memory, and overview lists no longer load whole Job rows (description and JSONB settings). See report A5.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] No query behind candidate detail selects `password_hash`, and member queries select it nowhere
- [ ] Every `include` of a user, job or candidate on these reads names only the columns used
- [ ] API responses are unchanged
- [ ] The captured SQL (or an equivalent check) shows the narrowed columns
