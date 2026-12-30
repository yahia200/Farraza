# 09: A Move from an old screen is refused

**What to build:** A recruiter whose screen is out of date can no longer undo a colleague's reject or hire. The Move is refused with "Someone else just moved this candidate", and the screen then shows where the Candidate really is. Moving the same card twice in quick succession still works. Finding A-23. Spec stories 1, 2, 3.

- The Move request gains an optional `fromStageId`: the Stage the person was looking at. When it is not the Application's current Stage, the API answers the existing 409.
- "Already in that stage" is still checked first. Without the field, the API behaves as today. The conditional write stays.
- The candidate sheet sends the Stage the **server** gave it, not the optimistic one.
- The board sends the column the card is **shown in**, including the person's own Move still in progress. The server's column would give a false 409 on a second quick Move.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Shared tests: the Move request with and without `fromStageId`
- [x] API service tests: current Stage, out-of-date Stage, no `fromStageId`, already in the target Stage, and an interviewer still refused (the first service tests for Moves)
- [x] Browser check with two browsers: reject in one, Move in the other; the Move is refused and the board shows the Candidate as rejected
- [x] Browser check in one browser: move one card twice quickly; both Moves succeed
- [x] The API rules describe `fromStageId`, and the database doc says a Move is also refused when the sender's Stage is out of date, in the same commit
- [x] Results recorded below

**Release:** the API must be live before the web app. An older API answers 400 to `fromStageId` (ticket 17).

## Comments

**2026-12-25, implementer.** Built and covered by tests: `packages/shared/src/applications.test.ts` (3 new) and `apps/api/src/pipeline/pipeline.move.spec.ts` (9 new, with the real policy). The out-of-date case was seen failing before the check was added. The browser checks are not run yet; the steps are below. "Results recorded below" stays open until they are.

**For the verifier.** Use a Job with a candidate in Applied, signed in as two different Members who can move candidates (owner, admin or recruiter) in two browsers, A and B.

1. **Board, out-of-date screen.** Open the Job's board in A and B, with the candidate in Applied in both. In A, move them to Rejected. Without reloading B, move them from Applied to Interview in B.
   Expected in B: the toast "Couldn't move the candidate" with "Someone else just moved this candidate. Reload and try again.", and the card then shows in Rejected without a reload. After a reload of A the card is still in Rejected, and the candidate's activity has the reject but no Move to Interview.
   Proves: `fromStageId: from.id` in `pipeline-board.tsx`, the `dto.fromStageId !== from.id` check in `PipelineService.move`, and the `revalidatePath` on a 409 in `moveApplication` (`app/actions/applications.ts`).
2. **Sheet, out-of-date screen.** Put the candidate back in Applied and reload B. Open the candidate's sheet in B, then reject them in A. In B's sheet choose Interview in the Stage control.
   Expected in B: the same toast, and the Stage control then shows Rejected.
   Proves: `fromStageId: stageId` in `candidate-move.tsx`.
3. **Two quick Moves, one browser.** In browser devtools set the network to "Slow 4G" so the first Move is still running. On the board move one card Applied to Screening, then straight away Screening to Interview.
   Expected: no toast, the card ends in Interview, still there after a reload, and the activity lists both Moves (Applied to Screening, Screening to Interview).
   Proves: the board sends the column the card is shown in (`optimisticColumns`), not the server's. With the server's column the second Move would be refused.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All three steps pass. The old board and the old sheet both show "Someone else just moved this candidate. Reload and try again." and then Rejected, without a reload; the activity has no Move to Interview. Two quick Moves with every request delayed by 1.5 seconds: no toast, the card ends in Interview, and both Moves are in the activity.
