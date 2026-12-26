# 11: Re-checks and match scores finish and show up

**What to build:** Tests of the background queue on real Postgres, with the fake embedder. Story 16.

- **A submit** with a readable CV gets its Requirement result at once and its match score shortly after. Both show on the Candidate.
- **Changed Requirements:** the Re-check button gives the right number, the run finishes, the count goes to 0, and the board shows the new results without a manual reload.
- **A CV that can't be read** is marked so, and doesn't block the run.
- **The embedder fails for one Application:** the submit still succeeds, and that Application shows its state instead of a score. A later Re-check scores it.
- **An API that can't reach its queue** exits with an error instead of starting. This starts a second API process on a spare port, with the queue address pointing at a closed port.

The fake embedder needs a way to fail for one Application only. A marker word in the invented CV is enough.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [ ] Every point above
- [ ] Results are waited for on the page or through the API, with no fixed waits
- [ ] The second API process is stopped even when its test fails
- [ ] A-41 (a Re-check while the embedder is down wipes scores) isn't tested here. It is open and goes in ticket 12
- [ ] Seen failing for the right reason: record what was broken

## Comments
