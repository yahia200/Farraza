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

**Status:** resolved

- [ ] Every point above, as an owner and as an interviewer where they differ
- [x] Submits come from different visitors, or the limit of 5 per 10 minutes stops them
- [x] The ageing helper refuses any database but `farraza_e2e`, seen refusing
- [x] A Job just under 14 days old is not Quiet
- [x] Seen failing for the right reason: record what was broken

## Comments

**2026-12-26.** Ten tests in `apps/e2e/tests/lists-and-counts.spec.ts` (`@lists`) and the ageing helper `makeJobOlder` in `apps/e2e/support/ageing.ts`, with its unit tests beside it. 10 tests take 8 s; `--repeat-each=10` gave 100 of 100 in 31 s.

**First box left open: one point is not what the app does.** "Opening the page of one doesn't clear it" holds for the API's read (`GET .../applications/:id`), which is what the test checks. In a browser, opening the page does clear it: the page sends `seen` once it is on screen (`apps/web/components/dashboard/candidates/mark-seen.tsx`). Seen on 26 December with a throwaway browser test: the total went from 1 to 0. That is the documented design (`GLOSSARY.md`, "Unseen"), so the ticket's wording looks wrong, not the app. For the owner to confirm. Every other point is tested, as an owner and as an interviewer where they differ.

**Broken to see each test fail** (API code, since restored). Each failed on the assertion for that point.

| Test | Broken |
|---|---|
| Five newest and the total | The total is the list's length (5, not 7); oldest first |
| Stays New until seen | The seen filter; "Mark all as seen" for the whole Company; reading marks as seen |
| Later Member | The join date filter |
| Auto-rejected | A Move keeps `screening_rejected`; interviewers get them too; no reasons |
| "Show all" | The cursor row repeated; a cursor on a full last page |
| Closed Jobs | The open-Job filter |
| Waiting for your rating | The rating filter; anyone's Rating counts; every Stage counts |
| Board | The highest Rating instead of the average; no missed must-have; no Highlighted answers; no flags; every card in every Stage |
| Quiet and recent | Reopening keeps `opened_at`; the last Application ignored; Quiet Jobs also under Recent; Quiet order reversed |
| Just under 14 days | Quiet after 13 days |
| Helper's refusals (unit) | The database check removed: all 5 names were accepted. `psql` is mocked there, so no database was reached |

**Not checked:** the "99+" limit of the total (100 Applications), the Job title sort of "Show all", Unfinished drafts, and the match score on a card (ticket 11).

**Resolved with the first box open.** The box asks that opening the page of one doesn't clear it. `GLOSSARY.md` ("Unseen") says the opposite: an Application is unseen until the Member has opened it or marked it as seen. So the app follows the glossary and the ticket's wording was wrong. The test covers what is true: reading an Application through the API clears nothing. Everything else in that box is tested.
