# candidates

Paths are shortened: `pipeline/` is `apps/api/src/pipeline/`, `cand/` is `apps/web/components/dashboard/candidates/`, `routes/` is `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/`, `actions` is `apps/web/app/actions/applications.ts`.

Statement counts for GET routes are measured (`baseline.json`, owner, `company-1`). Counts for writes are read from the code and leave out `BEGIN`/`COMMIT`. Request counts are read from the code, checked against the browser measurements in `.scratch/row-reads/report.md` and `.scratch/limits-audit/issues/07-*.md`; no browser was run in this review.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Candidates page, table or board, hard load | 4: users/me, companies, job, board (a manager on a Job that is not open: +1, form) | 1 + 2 + 5 + 9 = 17 | none | `routes/layout.tsx` reads the board once for both views. Board: 66 ms, 164 KB, 1,196 rows, 16,523 index entries at 312 Applications (A-03) |
| Switch table/board | 0 | 0 | none | `cand/candidates-views.tsx`, one payload |
| Open a candidate from the list | 4: companies and job together, then the detail, then `seen` | 2 + 5 + 12 + 3 = 22 | none | `routes/[applicationId]/page.tsx:25`, `cand/candidate-detail.tsx:43`, `cand/mark-seen.tsx:26`. See candidates 4 and 5 |
| `GET .../applications/:id` | 1 | 12 (4 in a row, then 6 together, then 2 together) | none | `pipeline/pipeline.repository.ts:277`; 12 ms, 21 rows |
| `POST .../seen` | 1 | 3 | none | `pipeline/pipeline.repository.ts:243`, one idempotent statement. The action revalidates nothing, so the page is not rendered again |
| Move, from the board | 5: the write, then users/me, companies, job, board | 6 + 17 | none | `pipeline/pipeline.service.ts:335`, `actions:266`. See candidate 1 |
| Move, rate or note, sheet open | 6: as above plus the detail | 6 (move, note) or 7 (rate) + 29 | none | `actions:229,266,315` |
| Save Highlighted questions | 5 | 5 + 17 | none | `cand/highlighted-questions-picker.tsx`, sent once when the popover closes |
| Open a file preview (new tab) | 2, one after the other: the whole detail, then `view` | 12 + 4 = 16 | presigning is local; the browser reads the bytes from the bucket | `cand/file-viewers.tsx:43`. See candidate 6 |
| Download a file | 1 | 4 | presigning is local | `cand/download-file-button.tsx`, minted per click |

## Candidates

### 1. A move from an out-of-date board silently undoes a colleague's move
- Where: `pipeline/pipeline.service.ts:348` (the "from" Stage is read at request time), `pipeline/pipeline.repository.ts:447-461` (the conditional update uses that Stage), `packages/shared/src/applications.ts:58` (the body holds only `stageId`), `actions:266`, `cand/pipeline-board.tsx:83`, `cand/candidate-move.tsx:49`
- Claim: When a colleague has rejected or hired a candidate since your board or sheet loaded, moving that candidate from the Stage you still see succeeds and reverses the decision, and neither of you is told. The "Someone else just moved this candidate" 409 only covers the few milliseconds between the API's own read and its write.
- Evidence: Measured for the database part, traced for the rest.
  - Steps: A loads the board with X in Applied. B moves X to Rejected. A drags X to Interview. The API reads X's Stage now (Rejected), uses it as `from`, and the condition matches.
  - Replayed in a rolled-back transaction on `farraza_scale`: B's update 1 row; the API's read of "from" gives the Rejected Stage; A's update 1 row; X ends `active` in Interview. With the Stage A was looking at as the condition, A's update changes 0 rows, which is the existing 409 path.
  - The window is long: nothing refreshes an open board, and the browser may reuse the private-cache copy for 5 minutes (`apps/web/node_modules/next/dist/docs/app/api-reference/functions/cacheLife.md`, `stale`).
  - The history does keep both moves ("Moved from Rejected to Interview"), so it can be traced afterwards by someone who looks.
- Change: Add an optional `fromStageId` to `moveApplicationSchema`; the board and the sheet send the Stage they show; `move` answers the existing 409 when the current Stage is not that one. The action already refreshes the page on a 409, so A then sees where X really is. No schema change. Small. Risk: the body is a `strictObject`, so the API has to be deployed before the web app. Two quick moves of one card need the second to send the optimistic Stage, which is what the board's `from` already is.

### 2. Retrying a note after a lost response saves it twice, and a note cannot be deleted
- Where: `cand/candidate-activity.tsx:58-66`, `actions:229`, `pipeline/pipeline.repository.ts:528-548`, `packages/shared/src/applications.ts:63`
- Claim: If the note is saved but the answer does not reach the browser (phone loses signal, the connection to the API drops), the Member reads "Couldn't add the note, check your connection and try again" and gets the text back in the box. Pressing the button again stores a second identical note and a second event, for good, because notes are append-only.
- Evidence: Traced. The rejected action is caught at `:59`, treated as "not saved", and the text is restored at `:66`. No request carries anything that identifies the attempt, `Note.create` is unconditional, and `notes` has no unique constraint except its generated `id` (`\d notes`). Moves do not have this problem (a retry gets 409 "already in that stage"), nor do Ratings (upsert).
- Change: The composer makes a UUID per note and sends it as an optional `id`, keeping it while the restored text is unchanged. The repository inserts with that id and, when it already exists for the same author and Application, returns the stored note without a second event. No schema change (`notes.id` is already the primary key). Small. Risk: the "already exists" branch must check author and Application, or it could return somebody else's note; deploy the API first (`strictObject`).

### 3. A failed note is thrown away if the Member has started typing the next one
- Where: `cand/candidate-activity.tsx:55` (box cleared at once), `:65-67` (text put back only into an empty box)
- Claim: The box is cleared and stays editable while a note is being sent, so a Member can type a second note; if the first one then fails, its text is gone from the page and only a toast says it was not added. Notes can be 5,000 characters.
- Evidence: Traced. Submit A; `form.reset({ body: '' })` empties the box; only the button is disabled while pending (`:126`), not the text area (`:115`); type the start of B; A fails; the optimistic entry disappears when the transition ends, and `if (!form.getValues('body'))` is false, so A is not restored anywhere. The comment shows the branch protects B on purpose; what happens to A is not mentioned. A cold API makes the wait, and so the chance to start typing, longer.
- Change: When the box is not empty, put A back above what was typed (`A`, blank line, `B`). One line. Risk: the two together can pass 5,000 characters, and then the form's own message says so.

### 4. Opening a candidate asks for the company list and the Job again
- Where: `routes/[applicationId]/page.tsx:25`, `cand/candidate-detail.tsx:43`, `pipeline/pipeline.service.ts:244-245`, `apps/web/lib/dal.ts:523`
- Claim: Every candidate opened from the list costs two extra API requests (`GET /companies` and `GET .../jobs/:jobSlug`), and the detail request waits for both. They are only used for `canMove`, the Stages and the rating Criteria, all of which the detail route already has in memory.
- Evidence: Traced, on top of an earlier browser measurement.
  - Row reads measured 5 requests per open: users/me, companies, job, detail, seen. Limits ticket 07 removed users/me and confirmed that in a browser, which leaves 4. `use cache: private` keeps nothing on the server between requests (`apps/web/node_modules/next/dist/docs/app/api-reference/directives/use-cache-private.md`), so the layout's copies are not reused.
  - `detail()` calls `jobs.get()`, which returns the Job with its Stages and `ratingCriteria`, and `membership.role` is on the request. Baseline for the two requests saved: 2 + 5 statements, 203 + 112 rows.
  - The page awaits the pair before it renders `CandidateDetail`, which then awaits the detail: two round trips in a row.
- Change: Return `stages`, `ratingCriteria` and the viewer's `role` with the detail, the way `viewerId` was added, map them in `getApplication`, and drop the two calls from the page. 4 requests become 2 (detail and `seen`), 22 statements become 15, and one round trip goes. No new statement. Small. Risk: a slightly wider response. On a hard load or after a write the layout reads both anyway, so nothing is saved there. A slug the Member has no access to then shows "Candidate not found" in the sheet while the layout still gives the 404 page.

### 5. Opening an Application you have already seen still sends "seen"
- Where: `cand/candidate-detail.tsx:61`, `cand/mark-seen.tsx:23-28`, `pipeline/pipeline.service.ts:244,324`, `pipeline/pipeline.controller.ts:26,62`
- Claim: The sheet sends `POST .../seen` every time it is shown, although only a Member's first view changes anything. Each later visit (to rate, to move, to compare) costs one API request that does nothing.
- Evidence: Traced. `MarkSeen` is rendered without a condition and its Effect runs on every mount; it also runs again when Next.js shows a kept page again (`apps/web/node_modules/next/dist/docs/app/guides/preserving-ui-state.md`, "React re-runs its Effects"). The insert is `ON CONFLICT DO NOTHING` (`pipeline/pipeline.repository.ts:243`), so a repeat runs 3 statements and writes nothing. Next.js also sends Server Actions one at a time per browser tab (`docs/app/guides/server-actions.md`, "Sequential dispatch on the client"), so a click on Move or Download right after opening waits for it. How often people reopen Applications is not known.
- Change: The detail also returns `seen` for the caller: true when an `application_views` row exists for the pair, or when the Application was submitted before the membership's `applicationsSeenBefore` (already on the request). Render `MarkSeen` only when it is false. Costs one lookup on the unique index `(membership_id, application_id)` in the group of six parallel reads. Small. Risk: a cached detail can still say `false` for a few minutes, which only repeats today's harmless request. With candidate 4, reopening a candidate goes from 4 requests to 1.

### 6. Viewing a CV takes two API requests, one of them the whole candidate
- Where: `apps/web/app/(viewer)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/files/[fileId]/page.tsx:44`, `cand/file-viewers.tsx:43`, `pipeline/pipeline.service.ts:292`, `pipeline/pipeline.repository.ts:434`
- Claim: The preview page loads the full detail (answers, notes, ratings, history, match results) only to show the file's name, type and size and the candidate's name, then the viewer asks for the link in a second request. Every CV or attachment viewed pays for both, one after the other, and it always opens in a new tab, so nothing is reused from the sheet.
- Evidence: Traced for the requests, measured for the statements: 12 for the detail and 4 for `view`. `findFile` already reads the file's whole row, so `view` has everything the page shows except the candidate's name.
- Change: Let `GET .../files/:fileId/view` also return the file's metadata and the candidate's name, and draw the header from that one answer in the client viewer. 2 requests become 1 and 16 statements become about 4 or 5. Medium: the page's header moves into a client component. Keep the link out of the rendered page, as `.claude/rules/web.md` asks; that is why the action, not the page, should make the call. Risk: an unknown file shows a message in the page instead of the 404 page, and a file that cannot be previewed (400) needs its name for the Download button, so that answer has to carry the metadata too.

## Checked and left alone

- Adding a note re-reads users/me, companies, the Job and the board, though none of them show notes (5 of the 6 requests). Not raised: without the refresh, the browser's cached copy of the sheet would miss the note for up to 5 minutes, and no small fix for that was proven.
- The board's two marker reads grow with the company (16,444 index entries here, 0.5 ms together). Already A-03.
- `applications` for the board: 624 rows and 1,502 buffers for 312 Applications, 6 ms. Fine at 100 per Job.
- The board reads the published form before the cards, although with no Highlighted question the two do not depend on each other. One local round trip, below the bar.
- Rating saves: one transaction, last write wins by design (`docs/db-schema.md` §7). Repeating one leaves at most an extra "kept their rating" line.
- Highlighted questions: one unconditional update, by design.
- File links: presigning makes no network call; 5 minutes for documents, 1 hour for video and audio.

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/pipeline/application.policy.ts` | in full | nothing |
| `apps/api/src/pipeline/dto/create-note.dto.ts` | in full | nothing |
| `apps/api/src/pipeline/dto/move-application.dto.ts` | in full | nothing |
| `apps/api/src/pipeline/dto/save-rating.dto.ts` | in full | nothing |
| `apps/api/src/pipeline/pipeline.controller.ts` | in full | 5. Opening an Application you have already seen still sends "seen" |
| `apps/api/src/pipeline/pipeline.module.ts` | in full | nothing |
| `apps/api/src/pipeline/pipeline.repository.ts` | in full | 1. A move from an out-of-date board; 2. Retrying a note; 6. Viewing a CV |
| `apps/api/src/pipeline/pipeline.service.ts` | in full | 1. A move from an out-of-date board; 4. Opening a candidate; 5. "seen"; 6. Viewing a CV |
| `apps/api/src/pipeline/pipeline.ts` | in full | nothing |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/page.tsx` | in full | 4. Opening a candidate asks for the company list and the Job again |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/layout.tsx` | in full | nothing |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/page.tsx` | in full | nothing |
| `apps/web/app/(viewer)/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]/files/[fileId]/page.tsx` | in full | 6. Viewing a CV takes two API requests |
| `apps/web/app/(viewer)/layout.tsx` | in full | nothing |
| `apps/web/app/actions/applications.ts` | in full | 1. A move from an out-of-date board; 2. Retrying a note |
| `apps/web/components/dashboard/candidates/activity-items.ts` | in full | nothing |
| `apps/web/components/dashboard/candidates/candidate-activity.tsx` | in full | 2. Retrying a note; 3. A failed note is thrown away |
| `apps/web/components/dashboard/candidates/candidate-detail.tsx` | in full | 4. Opening a candidate; 5. "seen" |
| `apps/web/components/dashboard/candidates/candidate-move.tsx` | in full | 1. A move from an out-of-date board |
| `apps/web/components/dashboard/candidates/download-file-button.tsx` | in full | nothing |
| `apps/web/components/dashboard/candidates/file-viewers.tsx` | in full | 6. Viewing a CV takes two API requests |
| `apps/web/components/dashboard/candidates/highlighted-questions-picker.tsx` | in full | nothing |
| `apps/web/components/dashboard/candidates/mark-seen.tsx` | in full | 5. Opening an Application you have already seen still sends "seen" |
| `apps/web/components/dashboard/candidates/pipeline-board.tsx` | in full | 1. A move from an out-of-date board |
| `apps/web/components/dashboard/candidates/rating-control.tsx` | in full | nothing |
| `packages/shared/src/highlight-display.ts` | in full | nothing |
| `packages/shared/src/highlights.ts` | in full | nothing |
| `packages/shared/src/match-sort.ts` | in full | nothing |
| `packages/shared/src/pipeline.ts` | in full | nothing |
| `packages/shared/src/rating-criteria.ts` | in full | nothing |
| `packages/shared/src/ratings.ts` | in full | nothing |
