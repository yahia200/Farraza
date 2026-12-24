# 03: Cheap New applications query

**What to build:** The overview's New applications and "Show all" show exactly what they show today, but read a few hundred rows instead of millions of index entries: an Application stores whether it is still where a reject Screening rule put it, the company's index serves the newest-first read, and the open-Job check stays inside the company. All three land together: the index alone made the query far worse. See report A2 and B1.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `applications.screening_rejected` is set at submit and cleared by every change that takes an Application away from where a reject rule put it
- [ ] Unseen rows and total are the same as before for admins, recruiters and interviewers, including: auto-rejected, moved back to active, and rejected again by hand
- [ ] No `application_events` subquery remains in the Unseen filter (the reasons read for shown rows stays)
- [ ] The new index replaces the single-column company index, and the open-Job check reads only this company's Jobs
- [ ] A one-off backfill script for existing data, following the last-application backfill; seeds set the column
- [ ] Measured on `rowreads_scale` at 1, 30 and 400 day watermarks, numbers reported
- [ ] `docs/db-schema.md` and `.claude/rules/api.md` updated
