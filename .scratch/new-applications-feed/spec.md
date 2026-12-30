Status: ready-for-agent

# Review New applications in a panel, as a feed

Related: `.scratch/dashboard-overview/spec.md` (superseded by this spec where they differ), `.claude/rules/web/overview.md`, `.claude/rules/web/candidate-sheet.md`, `.claude/rules/api/overview.md`, the glossary entries **Unseen**, **Application**, **Candidate**, **Rating**.

## Problem Statement

The overview already lists a Member's New applications across all open Jobs. But clicking a name opens that Job's Candidates page with the candidate's sheet on top, and closing the sheet leaves the Member on the Job's page. Reviewing ten new people means ten trips into Job pages and back, and each return reads the whole overview again.

## Solution

Clicking a name opens the same sheet over the overview. Previous and Next walk through the list without closing it. The list works as a feed: it shows the 10 newest, each person opened leaves it, and only the one person who takes their place is fetched, until the Member is told they are all caught up. The separate New applications page goes away.

## User Stories

1. As a Member, I want a new application to open over the overview, so that I don't lose my place.
2. As a Member, I want Previous and Next in the sheet, so that I can go through everyone without closing it.
3. As a Member, I want the sheet to open on the person I clicked, with the people above them still reachable, so that nobody is skipped.
4. As a Member, I want people I have opened to leave the table and others to take their place, so that the table shows only what is left.
5. As a Member, I want to go back to someone I opened a moment ago, so that a wrong click costs nothing.
6. As an owner, admin or recruiter, I want to move, rate and write notes in the sheet, so that I never need the Job's page to act.
7. As a Member, I want to see which Job the person applied for, so that I can judge them against it.
8. As a Member, I want to be told when I have gone through everyone, so that I know I can stop.
9. As a Member, I want a warning before I lose an unsaved note or Rating, so that pressing Next is safe.
10. As a Member, I want reload and a copied link to open the same person, so that I can share them with a colleague.
11. As an interviewer, I want "Waiting for your rating" to work the same way, so that two lists on one page don't behave differently.
12. As the owner, I want opening a person to read only the next one from the database, so that a long review stays cheap.
13. As the owner, I want the applications to reload without the rest of the overview, so that a review never reads what it can't have changed.

## Behaviour

### Opening

- Applies to every candidate name on the overview: New applications and Waiting for your rating.
- The sheet has everything it has today, with the same permissions. Interviewers still can't move anyone.
- The header also shows the Job title, linking to that Job's Candidates. Only when the sheet is opened from the overview: on the Job's own page it would repeat what is on screen.
- The CV still opens in a new tab.
- The open candidate is in the page's address. Reload and a shared link open the same person.
- Opening adds one browser history entry. Previous and Next replace it, so the browser's Back closes the sheet.

### The table

- New applications shows the 10 newest. No "Show all", no sorting.
- A person who has been opened leaves the table straight away, and the next one joins the end of it.
- "Mark all as seen" stays. With more than 10 waiting, it and opening people are the only ways past the tenth; each Job's Candidates page still lists everyone.
- The number beside New applications goes down by one for each person opened. The API stops counting at 100, so "99+" stays until the applications are next reloaded.
- The applications reload, without the rest of the page, when the sheet is closed after someone was opened, and on return from another page. That brings in colleagues' changes and corrects the number.

### The list behind Previous and Next

- When the sheet opens, it takes the rows of the table in their order and starts at the row that was clicked.
- It keeps that list while it is open, whatever happens to the table. People already opened stay in it.
- Each person who joins the table joins the end of the list too, so Next goes past the first 10.
- Reloading, or going to another page and back, rebuilds the list without the people already opened. The person in the address comes first if they are no longer listed.

### The end of the list

| Where the Member is                                    | The Next button                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| Others follow                                          | **Next**                                                            |
| Last in the list, someone before them is unopened      | **Next**, disabled, with the reason in a tooltip (`DisabledReason`) |
| Nobody is left unopened, wherever they are in the list | **Finish**                                                          |

- Previous is disabled only on the first person.
- Finish first checks for applications that arrived during the review. If there are any, they join the end and Next continues. If the check fails, the sheet says so and stays: it must not claim "caught up" without knowing.
- Otherwise the sheet shows a last step: a check mark that draws itself, "You're all caught up", how many the Member went through, and a Close button.
- No confetti or other loud effect: the Member may have just rejected several people, and sees this often.
- "Mark all as seen", and opening the overview with nothing new, keep today's plain "No new applications."

### Acting on a candidate

- Moving, rejecting, rating or adding a note leaves the sheet on that person.
- With an unsaved note or an unsaved Rating, pressing Previous, Next or Finish, or closing the sheet, asks before discarding it.

### Waiting for your rating

- The same sheet, with its own list. It still shows 5. "Unopened" in the table above reads "unrated" here: a row leaves once this interviewer has rated the person, not when they open them.
- Each saved Rating reloads the applications, which brings the next person in.
- An interviewer who skips people without rating them gets the disabled Next at the end, and no "caught up" step.
- Nobody shows in both lists: a person who is in the New applications table is left out here until they leave it.

### Layout

- Previous and Next sit in a bar fixed to the bottom of the sheet, so they stay in place while its content scrolls.

## Implementation Decisions

### One new row for each person seen

**API.** `GET companies/:companySlug/overview/new-applications` stays, for the next row:

- `after` as today: the last Application listed, Unseen or not.
- `limit`, new: 1 to 10. The browser asks for the rows it is missing, so 1 as a rule, and more only after a failed call.
- The answer is `{ items }`. `nextCursor` goes: working it out reads one row more than was asked for. Fewer rows than `limit` means that nothing follows.
- `sort` stays for now (the owner, 2026-12-27), although the web app sends none. The bound below belongs to the order by date only, so leave it out when `sort` is given.

**The query change: the read must not walk past the people already opened.** Today it does: "older than the last one" is an `EXISTS` over the last row, which Postgres can't use to choose where to start in `applications_unseen_idx`, so it starts at the newest. Read the last row's `submitted_at` first and add a plain `submitted_at <` that time plus 1 ms. Keep the `EXISTS`: a `Date` has no microseconds, so the plain bound only says where to start, and the `EXISTS` still decides exactly. No such Application gives an empty list, as today. The cost is then the same after 10 people as after 300.

**No schema change.** The owner allowed a small one on 2026-12-27, but the existing index is enough. Turned down: a stored counter or an inbox table per Member (every submit, Move, Job close and role change would have to update it), and having the "seen" call return the next row (it saves one request's sign-in and membership reads, but ties the pipeline module to the overview).

**Finish: `POST companies/:companySlug/overview/finish-review`,** body `{ newestId }`, the newest person in the sheet's list. It looks for Unseen Applications as the overview does. If there are any it returns them and changes nothing. If there are none it moves this Member's `applications_seen_before` to the `submitted_at` of `newestId`, never backwards, and returns an empty list. Later reads then start after the reviewed people instead of walking past each one.

- Not to the current time, as "Mark all as seen" does: someone applying in that moment would count as seen.
- It can't be done while people are being opened, because the list goes from newest to oldest and the mark covers everything before a time.
- Accepted side effect, the one "Mark all as seen" has: an Application the Member never saw because its Job was closed counts as seen if that Job reopens.
- `newestId` that is none of the company's Applications is a 404. The name of the route is a proposal.

**Web.** One Server Action marks the Application as seen and reads the next row, so that the browser makes one call: it sends actions one at a time (`apps/web/node_modules/next/dist/docs/app/getting-started/mutating-data.md`, "Good to know"). It revalidates nothing. The table and the sheet's list are client state fed by it. A row whose id is already listed is skipped, because two quick opens can ask for rows after the same person. If marking or reading fails, the table is a row short and the next open asks for both.

**Measured on 2026-12-27** on a scratch database of 50,000 Applications (9,984 in this company, 12 open Jobs, owner role, more than 300 Unseen). The repository and service were called directly, so the sign-in and membership reads of each request are left out. The bound was added from outside, in a throwaway script, and each read returned the right person:

| Read                                              | Statements | Rows read | Buffers |
| ------------------------------------------------- | ---------- | --------- | ------- |
| Next person after 10 opened, query as it is today | 2          | 29        | 43      |
| Next person after 100, as it is today             | 2          | 161       | 185     |
| Next person after 300, as it is today             | 3          | 453       | 498     |
| **Next person after 10, with the bound**          | 3          | 18        | 34      |
| **Next person after 100, with the bound**         | 3          | 18        | 34      |
| **Next person after 300, with the bound**         | 4          | 20        | 39      |
| The check behind Finish, after 300                | 3          | 753       | 1,696   |
| Whole overview, nobody opened                     | 6          | 195       | 404     |
| Whole overview, 300 opened                        | 6          | 1,779     | 3,277   |
| **Whole overview, 300 opened, mark moved**        | 4          | 30        | 37      |

Of the 18 rows, 12 are the open Jobs. The extra statement after 300 reads that person's rejection reasons. The check behind Finish runs once per review. Asking only for people newer than the first one costs 14 rows, but would miss someone older who became Unseen meanwhile (a Job reopened), and moving the mark would then hide them.

### Reloading only the applications

**API: `GET companies/:companySlug/overview/applications`,** new: `{ newApplications, waitingForRating? }`, the same two keys as the overview, for the same roles. `OverviewService.get` uses the same method for its part, so the two can't differ. The first load stays one `GET .../overview`: as two requests it would read the session, the membership and the open Jobs twice.

What it leaves out is small, because the applications are most of the overview's cost: about 21 of 195 rows for an owner, the drafts (worked out from the measurements, not measured itself). The larger saving is in **when** it runs: once when the sheet closes and once on return, not for each save.

**Web:** a Server Action that returns the data and revalidates nothing, as `loadNewApplications` does today. The lists are client state, so nothing else on the page is rendered.

**A save in the sheet reads only the candidate again.** Today a save calls `revalidatePath(CANDIDATES_ROUTE, 'layout')`, and on the overview that renders the whole page again, layout included. So:

1. From the overview, `moveApplication`, `saveRating` and `addApplicationNote` skip `revalidatePath`, on success and on the failures that call it today. From a Job's Candidates they keep it.
2. The control then replaces the address with itself (`router.replace(window.location.href, { scroll: false })`), which fetches the page segment only: the candidate. Do it inside the control's transition, or `useOptimistic` drops the new value before the fresh one is there. The real controls were not tried this way.
3. The sheet over the overview reads the Application **uncached**. `getApplication` is `'use cache: private'`, and on the dev server the sheet was then always one save behind. Next.js keeps such results on the server only in development (`use-cache-private.md`), so production should not show it, but development would.
4. The Job's own pages still hold the old data in the browser. A save here notes that in the tab, and a small client component in the Candidates layout then calls an action with that `revalidatePath` when it is next shown. It reads the board once, only after such a save. `router.refresh()` was not enough: on Back the board still showed the old Stage.

### The overview becomes a layout

The list goes in a layout and only the candidate in the page, in a route group so that the layout doesn't wrap the company's other pages: `[companySlug]/(overview)/layout.tsx` and `page.tsx`. A page is rendered again when its query changes, a layout is not (`next/dist/docs/app/api-reference/file-conventions/layout.md`).

**Address:** `?candidate=<applicationId>&job=<jobSlug>`. The Job is needed because `getApplication` reads an Application under its Job. Names keep being real links, so opening one in a new tab works.

**Checked in the running app on 2026-12-27,** with a throwaway panel on the dev server (Next.js 16.5.3), since removed. The counts are from development; production was not measured.

The last column is the design above, tested with throwaway buttons for a note and a Move.

| Action                                               | List in the page      | List in a layout              | Layout, quiet saves (chosen)               |
| ---------------------------------------------------- | --------------------- | ----------------------------- | ------------------------------------------ |
| Open a person, or press Next                         | 1 or 2 overview reads | None                          | **None**                                   |
| Save a note or a Move                                | Not counted           | 1 read each (4 for the first) | **None**                                   |
| Save a Rating                                        | Not counted           | 1 read                        | Not tried                                  |
| Reload the applications by action                    | Not tried             | Not tried                     | The page is not rendered again             |
| Each save shows in the sheet                         | Yes                   | Yes                           | Yes, four in a row, with the uncached read |
| A Move shows on the Job's board, by link and by Back | By link               | By link                       | Both, with step 4                          |
| Browser Back closes the sheet                        | Yes                   | Yes                           | Not tried again                            |

- **Refresh on return.** `RefreshWhenShownAgain` fetches only the page, so in a layout the list stayed old. Its way of noticing the return works in a layout; what it does then becomes the reload of the applications. After this change nothing else uses the component, so change it instead of adding a second one. **What changes for the Member:** after browser Back, a colleague's change to the Jobs and drafts lists shows only after a reload or a visit by link. Their own changes still show, because those actions revalidate the dashboard.
- **The sheet's content needs a `key` of the Application id.** Without one, a half-written note and an unsaved Rating were both still there on the next person, ready to be saved to the wrong one. With it, both were empty.

Turned down: Next.js intercepting routes, the documented pattern for this (`next/dist/docs/app/api-reference/file-conventions/intercepting-routes.md`). A route intercepted from the overview also matches every page below it (`headerRegex` in `next/dist/lib/generate-interception-routes-rewrites.js`), so it would catch clicks on a Job's own Candidates page. Read in the source, not run.

### The sheet

`CandidateDetail` is reused as it is, plus the Job title. `CandidateSheet` is tied to the Candidates route (its segment, its `jobSlug` and where closing goes), so the overview needs its own wrapper around the same `Sheet`.

Which button to show and what comes next is pure logic: put it in `@repo/shared` with tests. Its input is the ordered list, who has been opened (or rated), and the current position.

`motion` and Animate UI are installed; add no library. Follow the motion rules in `.claude/rules/web.md`. With reduced motion, the check mark is simply there.

### Removing the New applications page

- Delete `[companySlug]/new-applications/` and `overview/all-new-applications.tsx` with its skeleton.
- `overview/new-applications.tsx`: drop its "Show all". `ShowAllLink` stays, for the Jobs and drafts lists.
- `overview/new-applications-table.tsx`, `columns.tsx` and `data-table-features.ts`: drop sorting and its buttons.
- `nav-items.ts`: drop the special case that keeps Overview active on that page.
- `NEW_APPLICATIONS_SHOWN` becomes 10 and `NEW_APPLICATIONS_PAGE_SIZE` goes: `limit` defaults to 10. The skeleton of the section draws 10 rows.
- No redirect from the old address: there are no users yet.

### Docs

`.claude/rules/web/overview.md` (its `paths` too, because the page moves), `.claude/rules/web/candidate-sheet.md`, `.claude/rules/api/overview.md`, and the paths in `.claude/skills/api-audit/units.json`.

## Testing Decisions

- **Shared unit tests:** the button for each row of the table above; starting in the middle; everyone opened while the Member is at the top; one person only; late arrivals joining the end without repeats.
- **API repository spec:** the next-row read sends the plain `submitted_at` bound beside the `EXISTS`.
- **API service spec:** `limit` rows after the cursor; fewer at the end; none after the last; a `limit` of 0 or 11 is a 400; `overview/applications` equals the overview's two keys for each role; Finish returns late arrivals and leaves the mark, moves it when there are none, and never moves it back.
- **E2E** (`apps/e2e`, the `e2e` skill):
  - open from the overview with 12 new, go Next past the tenth, reach "You're all caught up", close, and still be on the overview with nothing new
  - start on the third row: Next is disabled at the end, and going back to the first two brings Finish
  - an application sent during the review comes before "You're all caught up"
  - two applications submitted in the same millisecond are both listed, once each
  - after "You're all caught up", an application sent next is new
  - two Moves and a note made in the sheet each show there at once, and on the Job's board, by link and by Back
  - opening people and saving send no request for the whole overview
  - a half-written note asks before Next, and is not in the next person's box
  - reload keeps the person open; Back closes the sheet
  - a colleague's change shows after going to another page and back
  - an interviewer sees no Stage control, and a saved Rating takes the person off Waiting for your rating
- **Existing E2E tests to change:** `lists-and-counts.spec.ts` ("shows the five newest", and the "Show all" test with its `allNewTo` helper), `company-separation.spec.ts` (expects `nextCursor`), `roles.spec.ts` (reads the route). The two new routes need their entries for `@roles` and `@separation`.
- **By hand in the browser pane:** the check mark, reduced motion, the bottom bar at 375px, and rows leaving and joining the table.

## Out of Scope

- A count of new applications in the sidebar.
- A Job filter on New applications.
- A split screen with the list beside the candidate.
- Showing the CV inside the sheet. It is too narrow for a full page. The best next step if reviewing still feels slow.
- A "7 left" counter in the sheet: the number beside New applications says it.
- Moving to the next person by itself after a Move.
- Keyboard shortcuts.
