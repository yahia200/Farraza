# 09: A Move from an old screen is refused

**What to build:** A recruiter whose screen is out of date can no longer undo a colleague's reject or hire. The Move is refused with "Someone else just moved this candidate", and the screen then shows where the Candidate really is. Moving the same card twice in quick succession still works. Finding A-23. Spec stories 1, 2, 3.

- The Move request gains an optional `fromStageId`: the Stage the person was looking at. When it is not the Application's current Stage, the API answers the existing 409.
- "Already in that stage" is still checked first. Without the field, the API behaves as today. The conditional write stays.
- The candidate sheet sends the Stage the **server** gave it, not the optimistic one.
- The board sends the column the card is **shown in**, including the person's own Move still in progress. The server's column would give a false 409 on a second quick Move.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Shared tests: the Move request with and without `fromStageId`
- [ ] API service tests: current Stage, out-of-date Stage, no `fromStageId`, already in the target Stage, and an interviewer still refused (the first service tests for Moves)
- [ ] Browser check with two browsers: reject in one, Move in the other; the Move is refused and the board shows the Candidate as rejected
- [ ] Browser check in one browser: move one card twice quickly; both Moves succeed
- [ ] The API rules describe `fromStageId`, and the database doc says a Move is also refused when the sender's Stage is out of date, in the same commit
- [ ] Results recorded below

**Release:** the API must be live before the web app. An older API answers 400 to `fromStageId` (ticket 17).
