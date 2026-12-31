# 09: HR sees that a Job is full or nearly full

**What to build:** A manager sees it coming when a Job fills up, and knows why nobody new applies once it is full. Spec: "Full Jobs", stories 28 to 32.

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] "Full" takes the place of "Open" in the job list and on the Job, so the same fact isn't shown twice. A draft or closed Job never shows it
- [ ] In the filters of the job list, a full Job counts as open
- [ ] From 80 Applications on, the Job shows a short line such as "87 of 100 applications". Below 80 it shows nothing about the limit
- [ ] A Job that went over by one or two doesn't show a number above the limit
- [ ] The Job's own page reads the number once for this and the Edit limit. The job list gets it without one query per Job
- [ ] A full Job is never a Quiet job, and the glossary's Quiet job says so
- [ ] Reviewing, moving, rating, closing and reopening work as before in a full Job
- [ ] The number and "Full" are right after the next load. They don't have to change on an open screen
- [ ] Unit tests for the rule at 79, 80, 100 and 101. Service specs for the job list, the Job and Quiet jobs
- [ ] An end-to-end test written: a full Job shows "Full" in the list and is missing from Quiet jobs
- [ ] Checked in the browser pane at phone and desktop width, with 79, 80 and 100 Applications
- [ ] The guides for jobs and the overview describe it
- [ ] `pnpm check` passes
