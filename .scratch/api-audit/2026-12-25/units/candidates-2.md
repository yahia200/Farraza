# candidates

Read at 9b6fb48. "Statements" are the API's own SELECT/INSERT/UPDATE (no BEGIN/COMMIT). GET counts are from `baseline.json`; write counts are read from the code. API request counts per page action are read from the code, not observed in a browser.

## Flows

Paths are short: `web` = `apps/web`, `api` = `apps/api/src/pipeline`, `cand` = `apps/web/components/dashboard/candidates`.

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Load the board or table | 4: `users/me`, `companies`, Job, board (a manager's Job that is not open adds `form`) | 1 + 2 + 5 + 9 = 17 | none | `web/app/(dashboard)/layout.tsx:62-73`, `web/components/dashboard/jobs/job-page.tsx:47`, `candidates/layout.tsx:52`, `web/lib/dal.ts:374`; board: `api/pipeline.service.ts:140-242`. Table/Board switch: 0 |
| Open a candidate from the list | 4: `companies` and Job together, **then** the detail, then `seen` | 2 + 5 + 12 + 3 = 22 | none | `candidates/[applicationId]/page.tsx:25`, `cand/candidate-detail.tsx:43`, `cand/mark-seen.tsx:22-28`. The layout is not rendered again |
| `GET .../applications/:id` | 1 | 12: 4 in a row, 6 together, 2 together | none | `api/pipeline.repository.ts:277-318` |
| `POST .../seen` | 1 | 3 (session, membership, one `INSERT ... SELECT`) | none | `api/pipeline.repository.ts:243`. The action revalidates nothing, so nothing is rendered |
| Move, from the board | 5: the write, then the 4 page reads again | 6 + 17 = 23 | none | `cand/pipeline-board.tsx:72-96`, `web/app/actions/applications.ts:266-300`, `api/pipeline.service.ts:335-363`, `api/pipeline.repository.ts:447` |
| Move, from the sheet | 6: as above plus the detail | 6 + 17 + 12 = 35 | none | `cand/candidate-move.tsx:44-58` |
| Save a rating | 6 | 7 + 17 + 12 = 36 | none | `cand/rating-control.tsx:80-99`, `applications.ts:315-348`, `api/pipeline.repository.ts:485` |
| Add a note | 6 | 6 + 17 + 12 = 35 | none | `cand/candidate-activity.tsx:51-75`, `applications.ts:229-255`, `api/pipeline.repository.ts:528` |
| Choose Highlighted questions | 5 (one save when the popover closes) | the write is the `jobs` unit's | none | `cand/highlighted-questions-picker.tsx:74-99` |
| Open a file's preview page | 2: the whole detail, then `view` | 12 + 4 = 16 | the browser reads the file from the bucket | `(viewer)/.../files/[fileId]/page.tsx:44`, `cand/file-viewers.tsx:37-69` |
| Download a file | 1 | 4 | the browser reads the file from the bucket | `cand/download-file-button.tsx:36-56`, `applications.ts:182` |

The API only signs file links (`apps/api/src/storage/storage.service.ts:223-230`); it does not call the bucket, so a slow bucket holds up the browser and not the API. This unit has no background job, timer or in-memory state.

## Candidates

### A move from an out-of-date board silently undoes a colleague's decision

- Where: `packages/shared/src/applications.ts:58-60` (the body has only `stageId`), `apps/api/src/pipeline/pipeline.service.ts:348-360`, `apps/api/src/pipeline/pipeline.repository.ts:272-275` and `:447-461`, `apps/web/app/actions/applications.ts:266-280`, `apps/web/components/dashboard/candidates/pipeline-board.tsx:83`, `apps/web/components/dashboard/candidates/candidate-move.tsx:49`
- Claim: The API takes the "from" Stage from the database at the moment of the request, not from what the Member was looking at, so the 409 "Someone else just moved this candidate" only covers the milliseconds between that read and the write. If B rejects or hires a candidate while A's board is open, A's later drag from the old column succeeds, sets the candidate back to active, and tells neither of them.
- Evidence: Measured for the database part, Traced for the rest.
  - Steps: (1) A opens the board; X is in Applied. The list is in a layout that stays mounted and nothing polls or refreshes it, so it stays as loaded until A acts or reloads. (2) B rejects X: `status = 'rejected'`. (3) A drags X from Applied to Screening. `currentStageOf` returns Rejected, which is not the target, so there is no 409; the conditional `UPDATE` uses Rejected as its condition and matches.
  - Replayed in a rolled-back transaction on `farraza_scale` with the condition the code uses: B's update `UPDATE 1`, A's update `UPDATE 1`, final `status = active` in A's Stage. With the Stage A saw as the condition, A's update is `UPDATE 0`, which the service already turns into the 409.
  - `docs/db-schema.md:756` says concurrent moves "get a 409 instead of overwriting each other", and the comment in `candidate-move.tsx:19-22` expects the same.
  - Not lost: both moves stay in the Application's history, so the decision can be found by someone who looks. Two requests at the very same moment are safe: the ORM sends one `UPDATE ... WHERE id = $5 AND stage_id = $6` (captured from the installed version).
- Change: Send the Stage the Member saw (`fromStageId`) with the move, and answer the existing 409 when it is not the current Stage. The action already refreshes the page on a 409. It touches the schema, the service, the action and its two callers, and the specs. Make the field optional for one release, or a web app and an API deployed at different moments refuse each other's moves (the body is a `strictObject`). Cost: a Member on an old view has to move the card a second time.

### Trying a note again after a lost reply saves it twice, and it cannot be deleted

- Where: `apps/web/components/dashboard/candidates/candidate-activity.tsx:57-67`, `apps/web/app/actions/applications.ts:240-254`, `apps/api/src/pipeline/pipeline.service.ts:365-384`, `apps/api/src/pipeline/pipeline.repository.ts:528-558`
- Claim: When the note is saved but the reply does not reach the browser, the composer says "Check your connection and try again", puts the text back, and the second press saves a second note and a second history event. Notes have no edit or delete, so the duplicate stays.
- Evidence: Traced, with the database part Measured.
  - Steps: (1) the note and its event commit; (2) the connection drops before the browser has the action's reply (a phone losing signal, the web function stopping, the API instance being replaced); (3) the action call rejects, `catch` at line 59 sets the failure, and line 66 restores the text; (4) the Member presses Add note again.
  - Nothing recognises the repeat: `notes` has only its primary key as a unique constraint, the id is made by the database, and the same insert run twice in a rolled-back transaction gave 2 rows. `PipelineController` has no route that edits or deletes a note.
  - A double click is not a way in: the button is disabled while sending.
  - Moves and ratings do not have this problem in their data: a repeated move is a 409 "already in that stage", and a repeated rating is an upsert (it adds one "kept their rating" line to the history).
  - How often replies are lost was not measured.
- Change: The composer makes a UUID for a note and keeps it until that note succeeds; the API inserts it as the note's `id`, and a unique violation for the same author and Application answers as already saved. The insert and the event share a transaction, so the event is not repeated either. No schema change. The API must check that the existing row is the caller's own note on that Application before answering success, or an id could be used to probe other companies' notes.

### Opening a candidate makes two API requests for facts the detail request already has

- Where: `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/page.tsx:23-36`, `apps/web/components/dashboard/candidates/candidate-detail.tsx:43`, `apps/web/lib/dal.ts:120` and `:212`, `apps/api/src/pipeline/pipeline.service.ts:244-264`
- Claim: Every candidate opened from the list asks for the company list and the Job only to get the Member's role, the Job's Stages and its rating Criteria. The detail request starts only after both have answered, so the sheet waits for two round trips instead of one.
- Evidence: Traced.
  - The page uses `company.role`, `job.stages` and `job.ratingCriteria` and nothing else, apart from the two slugs it already has from the URL.
  - `PipelineService.detail` has all three in hand: `membership.role`, and `jobs.get`, which returns the Job with its Stages and `ratingCriteria`. It returns none of them.
  - `'use cache: private'` keeps nothing on the server between requests, and the layout that read the same data is not rendered on this navigation, so both are real requests. The earlier browser measurement counted `companies` and the Job among the requests for this action (`.scratch/limits-audit/03-jobs-candidates-pipeline.md:13`); ticket 07 since removed `users/me`.
  - Saves 2 of 4 API requests and 7 of 22 statements each time. Local times are 3 ms and 5 ms; the wait in production was not measured.
- Change: Add `stages`, `ratingCriteria` and the viewer's role to the detail response, and let the page call only `getApplication`. No new query. A company the Member is not in would then show "Candidate not found" in the sheet instead of the not-found page, unless the layout's own check gets there first. A move, rating or note saves no request, because the layout reads both again there.

### "Seen" is sent again for candidates the Member has already seen

- Where: `apps/web/components/dashboard/candidates/mark-seen.tsx:22-28`, `apps/web/components/dashboard/candidates/candidate-detail.tsx:61`, `apps/api/src/pipeline/pipeline.service.ts:244` and `:324-333`
- Claim: `MarkSeen` sends its request every time a sheet comes on screen, including for a candidate this Member has opened before and for one submitted before their "seen" date. For those the request changes nothing the Member can see.
- Evidence: Traced.
  - The Effect has no condition, and the detail does not say whether the Application is Unseen.
  - On a repeat, the insert hits `ON CONFLICT DO NOTHING` (`apps/api/src/pipeline/pipeline.repository.ts:255`). For an Application from before `applications_seen_before` it does write an `application_views` row, but the Unseen rule (`apps/api/src/overview/overview.repository.ts:330-349`) already leaves that Application out.
  - Reopening a candidate within the browser's 5-minute cache can need no read at all, and then this is the only API request the click makes.
  - Knowing it costs one more lookup in the detail: an index-only scan on `application_views_membership_id_application_id_key`, 0.2 ms (measured).
- Change: Return `unseen` with the detail (submitted after `applicationsSeenBefore`, which `CallerMembership` already carries, and no view row) and render `MarkSeen` only when it is true. Do not add the open-Job or status parts of the overview's rule, or an Application in a closed Job would come back as New if the Job reopens. A cached detail can still say `unseen` for a few minutes, which costs one harmless repeat.

### Opening a file reads the candidate's whole detail to show its name

- Where: `apps/web/app/(viewer)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/files/[fileId]/page.tsx:44-47`, `apps/web/components/dashboard/candidates/file-viewers.tsx:37-69`, `apps/api/src/pipeline/pipeline.service.ts:292-307`
- Claim: Each CV or attachment opened in its tab makes two API requests, one after the other: the full Application detail, used for the file's name, type and size and the candidate's name, and then the link. The file starts loading only after both.
- Evidence: Traced for the requests, Measured for the statements.
  - The preview opens in a new tab, so the detail the sheet already loaded cannot be reused (`use-cache-private.md`: the client cache "does not persist across page reloads").
  - The detail is 12 statements and carries answers, notes, ratings and history; `view` is 4 statements (`baseline.json`) and already reads the file's row.
- Change: Let `GET .../files/:fileId/view` also return the file's name, type and size and the candidate's name, and let the client viewer draw the header and the file from that one action. This keeps the rule in `.claude/rules/web.md` that a signed link is never rendered into a page. It saves 1 of 2 requests per file opened. Costs: the header arrives with the link instead of with the page, the `view` route needs the candidate's name (a join on its one file query), and a type that cannot be previewed must still return the name, where today it is a 400.

## Checked and left alone

- **Known, not raised again:** the board's two marker reads through the `company_id` index (A-03: 8,222 index entries each in this baseline), paging the board (A-11), and stored summaries (A-08). No "Reopen when" has come true. A failed read after a successful move, rating or note replaces the dashboard (A-21).
- **A note re-reads the board, which it cannot change.** The action's reply renders the whole page, and the installed Next.js has no smaller unit that also clears the browser's copy. Already counted in the limits audit; avoiding it means keeping notes in client state.
- **Rating races** (two tabs of one Member) are last-write-wins by design (`apps/api/src/pipeline/pipeline.repository.ts:477-484`).
- **A failed rating save drops the unsaved choices.** Documented behaviour of the control, and a toast says why.
- **Notes, events and ratings have no limit in the detail.** It matters at hundreds of entries on one Application.
- **Closing a sheet while "seen" is still being sent** does not refresh the page: Next.js refreshes after a discarded action only when that action revalidated (`apps/web/node_modules/next/dist/client/components/app-router-instance.js:82-88`).

## Files

| File | Read | Result |
|---|---|---|
| apps/api/src/pipeline/application.policy.ts | in full | nothing |
| apps/api/src/pipeline/dto/create-note.dto.ts | in full | Trying a note again after a lost reply saves it twice, and it cannot be deleted |
| apps/api/src/pipeline/dto/move-application.dto.ts | in full | A move from an out-of-date board silently undoes a colleague's decision |
| apps/api/src/pipeline/dto/save-rating.dto.ts | in full | nothing |
| apps/api/src/pipeline/pipeline.controller.ts | in full | Trying a note again after a lost reply saves it twice, and it cannot be deleted |
| apps/api/src/pipeline/pipeline.module.ts | in full | nothing |
| apps/api/src/pipeline/pipeline.repository.ts | in full | A move from an out-of-date board silently undoes a colleague's decision; Trying a note again after a lost reply saves it twice, and it cannot be deleted; "Seen" is sent again for candidates the Member has already seen |
| apps/api/src/pipeline/pipeline.service.ts | in full | A move from an out-of-date board silently undoes a colleague's decision; Trying a note again after a lost reply saves it twice, and it cannot be deleted; Opening a candidate makes two API requests for facts the detail request already has; "Seen" is sent again for candidates the Member has already seen; Opening a file reads the candidate's whole detail to show its name |
| apps/api/src/pipeline/pipeline.ts | in full | Opening a candidate makes two API requests for facts the detail request already has; "Seen" is sent again for candidates the Member has already seen |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/page.tsx | in full | Opening a candidate makes two API requests for facts the detail request already has |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/layout.tsx | in full | nothing |
| apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/page.tsx | in full | nothing |
| apps/web/app/(viewer)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/files/[fileId]/page.tsx | in full | Opening a file reads the candidate's whole detail to show its name |
| apps/web/app/(viewer)/layout.tsx | in full | nothing |
| apps/web/app/actions/applications.ts | in full | A move from an out-of-date board silently undoes a colleague's decision; Trying a note again after a lost reply saves it twice, and it cannot be deleted |
| apps/web/components/dashboard/candidates/activity-items.ts | in full | nothing |
| apps/web/components/dashboard/candidates/candidate-activity.tsx | in full | Trying a note again after a lost reply saves it twice, and it cannot be deleted |
| apps/web/components/dashboard/candidates/candidate-detail.tsx | in full | Opening a candidate makes two API requests for facts the detail request already has; "Seen" is sent again for candidates the Member has already seen |
| apps/web/components/dashboard/candidates/candidate-move.tsx | in full | A move from an out-of-date board silently undoes a colleague's decision |
| apps/web/components/dashboard/candidates/download-file-button.tsx | in full | nothing |
| apps/web/components/dashboard/candidates/file-viewers.tsx | in full | Opening a file reads the candidate's whole detail to show its name |
| apps/web/components/dashboard/candidates/highlighted-questions-picker.tsx | in full | nothing |
| apps/web/components/dashboard/candidates/mark-seen.tsx | in full | "Seen" is sent again for candidates the Member has already seen |
| apps/web/components/dashboard/candidates/pipeline-board.tsx | in full | A move from an out-of-date board silently undoes a colleague's decision |
| apps/web/components/dashboard/candidates/rating-control.tsx | in full | nothing |
| packages/shared/src/highlight-display.ts | in full | nothing |
| packages/shared/src/highlights.ts | in full | nothing |
| packages/shared/src/match-sort.ts | in full | nothing |
| packages/shared/src/pipeline.ts | in full | nothing |
| packages/shared/src/rating-criteria.ts | in full | nothing |
| packages/shared/src/ratings.ts | in full | nothing |
