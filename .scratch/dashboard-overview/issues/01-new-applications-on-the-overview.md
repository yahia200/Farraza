# 01: New applications on the overview

**What to build:** A Member opens the company overview and sees the **Unseen** Applications across all open Jobs, newest first, instead of the three cards that repeat the sidebar. Each row opens its Application. The "Make it yours" card stays as it is. This ticket adds the data that "unseen" needs and the `overview` module the later tickets extend. See the spec: "New applications", "Layout" and "Build".

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Memberships have `applications_seen_before`, starting at the join date, and there is an `application_views` table: one row per membership and Application with `seen_at`, unique on the pair, deleted with either. `docs/db-schema.md` is updated.
- [ ] One overview endpoint answers Members of the company only. The service decides what a role gets.
- [ ] The list holds active Applications of open Jobs that are unseen: submitted after `applications_seen_before` and with no view row. Applications of closed Jobs never show.
- [ ] 5 rows and the total count, newest first. No "Show all" yet.
- [ ] A row shows the Candidate's name, the Job title and when it was submitted (in the reader's time zone). The name opens the Application on its Job's candidates page.
- [ ] A Member who joined after an Application was submitted does not see it.
- [ ] With nothing new, the section stays and says so.
- [ ] The Jobs, Members and Settings cards are gone. The overview is one column.
- [ ] Nothing read from a CV and no match score is in the payload or on the page.
- [ ] After a colleague moves or rejects an Application, or a Job is closed, returning to the overview shows the new state.
- [ ] The loading skeleton has the shape of the new page.
- [ ] Service specs with an in-memory fake repository cover the rules above that the service decides.
