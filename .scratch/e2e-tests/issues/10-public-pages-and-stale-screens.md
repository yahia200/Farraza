# 10: Public pages are current, and an old screen can't undo work

**What to build:** Browser tests with two people, and tests of the cached public pages in the production build. Stories 10, 15.

**Public pages**

- Closing a Job takes it off the Company page and its apply page. Reopening brings both back.
- A new Job title, Company name, color or logo shows at once.
- A saved draft stays hidden; publishing shows it.
- One Company's sign-in and saves leave another Company's public pages cached: no new API request, counted by the proxy.

**Two people**

- One rejects while the other has the old board open. The second person's Move is refused with "Someone else just moved this candidate", and the card then shows in Rejected. The same from the Candidate's sheet.
- Dragging a card to another Stage moves it, and it is still there after a reload. The only drag test; the others use the menu.
- Two people change different fields of one Job, then of the Company. Both changes are kept.
- Setting the color from the overview leaves the name alone, and saving Company settings leaves an uploaded logo alone.
- An interviewer sees no control they can't use: no Move, no Job editing, no Member actions.

**Blocked by:** 09 (the proxy counts requests)

**Status:** ready-for-agent

- [ ] Every point above
- [ ] The cache test proves the page was cached first: a second load makes no API request
- [ ] Each cache test uses its own Company, because the cache lives as long as the server
- [ ] Seen failing for the right reason: one public refresh removed, and `fromStageId` left out

## Comments
