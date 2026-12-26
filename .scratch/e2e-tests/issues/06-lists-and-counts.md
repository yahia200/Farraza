# 06: The board, the overview and New applications show the right Applications

**What to build:** API tests that read the lists back from real Postgres after real submits and Moves. This is where the largest untested queries are. Story 11. The rules are in `.claude/rules/api.md`, "Company overview".

- **New applications:** newest first, with the right total. Opening the page of one doesn't clear it; marking it as seen does, and only for that Member. "Mark all as seen" clears the rest.
- **A later Member** sees only what was submitted after they joined.
- **Auto-rejected Applications:** listed for everyone except interviewers, with the reason. Moved back to active: still listed, no Rejected marker. Rejected again by hand: not listed. The row-reads work left this check open (`.scratch/row-reads/issues/03-cheap-new-applications-query.md`).
- **"Show all"** across more than one page: every Application once, none skipped, the last page has no cursor.
- **Closed Jobs** leave New applications and come back when reopened.
- **Waiting for your rating:** only for interviewers, only the Interview Stage, and gone after they rate.
- **Board:** each Application in its Stage, with its average Rating, Highlighted answers and markers. After a Move the counts match.
- **Quiet and recent Jobs:** a new Job, one that just got an Application, one reopened, and one made older than 14 days with the ageing helper, which is Quiet.

Built with it: the ageing helper (spec, "How a test is written"), for a Job. Ticket 08 adds email links.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] Every point above, as an owner and as an interviewer where they differ
- [ ] Submits come from different visitors, or the limit of 5 per 10 minutes stops them
- [ ] The ageing helper refuses any database but `farraza_e2e`, seen refusing
- [ ] A Job just under 14 days old is not Quiet
- [ ] Seen failing for the right reason: record what was broken

## Comments
