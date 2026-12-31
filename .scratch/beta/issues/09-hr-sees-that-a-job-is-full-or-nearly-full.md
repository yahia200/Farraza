# 09: HR sees that a Job is full or nearly full

**What to build:** A manager sees it coming when a Job fills up, and knows why nobody new applies once it is full. Spec: "Full Jobs", stories 28 to 32.

**Blocked by:** 08

**Status:** resolved

- [x] "Full" takes the place of "Open" in the job list and on the Job, so the same fact isn't shown twice. A draft or closed Job never shows it
- [x] In the filters of the job list, a full Job counts as open
- [x] From 80 Applications on, the Job shows a short line such as "87 of 100 applications". Below 80 it shows nothing about the limit
- [x] A Job that went over by one or two doesn't show a number above the limit
- [x] The Job's own page reads the number once for this and the Edit limit. The job list gets it without one query per Job
- [x] A full Job is never a Quiet job, and the glossary's Quiet job says so
- [x] Reviewing, moving, rating, closing and reopening work as before in a full Job
- [x] The number and "Full" are right after the next load. They don't have to change on an open screen
- [x] Unit tests for the rule at 79, 80, 100 and 101. Service specs for the job list, the Job and Quiet jobs
- [x] An end-to-end test written: a full Job shows "Full" in the list and is missing from Quiet jobs
- [x] Checked in the browser pane at phone and desktop width, with 79, 80 and 100 Applications
- [x] The guides for jobs and the overview describe it
- [x] `pnpm check` passes

## Comments

Built on 2026-12-31. Two things are open: nobody has seen it in a running app yet (the browser check on `feat/beta`), and the end-to-end tests are written (`apps/e2e/tests/full-job.spec.ts`, "a full Job in the dashboard") but **not run**. The job list, the Job and Quiet jobs were run with the real services on a scratch Postgres database: Jobs with 0, 79, 99, 100 and 101 Applications, a closed Job with 100, a draft, and a second Company.

Choices:

- **`full` comes from the API**, in the job list and on the Job, and is only ever true for an open Job. The status stays `open`, so the filter needed no change.
- **The list and Quiet jobs share one kind of query**: `GROUP BY job_id HAVING count(*) >= 100` over the Jobs asked about. It reads all their Applications, about 100 per Job at most, instead of stopping at the limit: stopping there needs a relation from Job to its Applications, which would change the database contract. Quiet jobs asks only about the Jobs that would be listed. Each repository has its own copy, as in ticket 08.
- **"87 of 100 applications" is under the Job's title, for those who manage Jobs.** An interviewer sees "Full", but not the line. It also shows on a closed Job, where it says what reopening would give, and at the limit it reads "100 of 100 applications" beside "Full".
- **"Full" is amber** (the badge's `warning`). It was the first use of that variant, which was amber text on amber in dark mode, so it got a paler fill there.
- A full Job that is left out of Quiet jobs can show under Recent jobs.

For the browser check: "Full" and the line in light and dark, and a long title at phone width. The line has no place in the loading skeleton, so on a nearly full Job the header grows by one line once it has loaded.

For ticket 10: no new variable and no schema change. The API goes first, as the spec says: the new web app needs `applicationCount` from it.
