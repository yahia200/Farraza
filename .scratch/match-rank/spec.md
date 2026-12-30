Status: resolved (all 5 tickets in `issues/` resolved; the release steps in ticket 05 are open and the owner's)

# Match rank

Written on 2026-12-30 after the grilling session of the same day. Marked *(filled in)*: details the owner was not asked about one by one.

Related: the Layer 3 spec (`.scratch/candidate-matching/layer3-spec.md`), the Layer 2 spec (`.scratch/keyword-match/spec.md`), the cutoff tests (`.scratch/embedding-match/issues/12-cutoff-testing-on-real-cvs.md`), ADR-0008, ADR-0010, the backlog (`docs/feature-backlog.md`: "Say that the match rank is only a suggestion", "Check the match rank against real hiring decisions", "Candidate list pagination"), and the glossary entries **Requirement**, **CV text**, **Application** and **Edit limit**.

**What this replaces.** In the Layer 3 spec: stories 1, 2, 4 and 12, the part of story 3 about saying why an Application has no score, and the decision that the two layers stay independent with no combined order. Story 5 (raw numbers stay hidden) and story 6 (the "Missing must-have" marker is never changed by Layer 3) still hold. No ADR is contradicted.

## Problem Statement

The candidate sheet labels each Requirement Strong, Related or Weak. Those labels don't help a reviewer:

- "Related" was right only 36% of the time on the test CVs. The true answer behind it was split fairly evenly between all three.
- "Strong" (74%) and "Weak" (85%) mostly repeat the keyword line above them. When a label contradicts the keyword check, it was right 5 times out of 49.

"Sort by score" is hard to understand too. It orders the list by a number nobody can see, a "score" sounds like a grade for the person, and a strong candidate can land at the bottom because scoring failed, with nothing in the list saying so.

## Solution

The labels and all scoring text leave the candidate sheet. The candidate table gets a **Match rank** column: 1, 2, 3 and so on, or "–" for an Application that can't be ranked. It replaces the "Sort by score" button.

The rank puts Applications that match the most must-have Requirements by keyword first, then those that match the most nice-to-haves. How closely the CV text matches (the embedding score) only breaks ties. A tooltip on each number says why it is there, such as "4/5 must-haves · 2/3 nice-to-haves". The rank is a guide: it never rejects, moves or flags anyone.

## User Stories

1. As a reviewer, I want a Match rank for each Application of a Job, so that I know who to look at first.
2. As a reviewer, I want the column to be called a rank and not a score, so that I don't read it as a grade for the person.
3. As a reviewer, I want to sort the table by Match rank from its header, so that it works like every other column.
4. As a reviewer, I want the table to still open with the newest Applications first, so that nothing changes until I choose to sort.
5. As a reviewer, I want Applications that match more must-haves to rank higher, so that the most important Requirements decide.
6. As a reviewer, I want nice-to-haves to count only among Applications with equal must-haves, so that extras never outweigh a must-have.
7. As a reviewer, I want ties broken by how closely the CV text matches, so that equal keyword results still have a useful order.
8. As a reviewer, I want to see how many must-haves and nice-to-haves were matched when I point at a rank, so that I understand the number and notice when even number 1 fits badly.
9. As a reviewer, I want that text to be very short, so that it doesn't get in the way when I check many people.
10. As a reviewer, I want "–" for an Application that can't be ranked, so that a missing rank never looks like a low one.
11. As a reviewer, I want "–" to stay last whichever way I sort, so that ranked people are always together.
12. As a reviewer, I want rejected Applications left out of the ranking, so that the numbers cover only people still being considered.
13. As a reviewer, I want hired and withdrawn Applications left out too, for the same reason.
14. As a reviewer, I want everyone below to move up when someone is rejected, so that the numbers have no gaps.
15. As a reviewer, I want a rank to stay the same when I filter by stage, so that number 3 means the same thing everywhere.
16. As a reviewer, I want an Application ranked by its keywords even when scoring failed, so that an outage on Farraza's side doesn't hide a strong candidate.
17. As a reviewer, I want an Application with a missing or unreadable CV to show "–", so that a failed read doesn't look like a bad match.
18. As a manager, I want Applications checked against older Requirements to show "–" until a Re-check, so that I never compare people on different Requirements.
19. As a manager, I want the column header to tell me when the Requirements changed and a Re-check is needed, so that I know why ranks are missing and what to do.
20. As a member who can't run a Re-check, I want the header to say only that the Requirements changed, so that I'm not sent to do something I can't.
21. As a manager of a Job with no keywords, I want Applications ranked by how closely the CV text matches, so that writing plain sentences still gives me an order.
22. As a manager of a Job with no Requirements, I want no Match rank column, so that I don't see a column of dashes.
23. As a reviewer, I want Applications that are exactly equal to share a rank, so that the list doesn't invent a difference.
24. As a reviewer, I want the header to say the rank is a guide and not a verdict, so that I don't rely on it blindly.
25. As a reviewer, I want the sheet to keep each Requirement's keyword result, so that I can see exactly what was found.
26. As a reviewer, I want the "Missing must-have" marker to stay exactly as it is.
27. As a screen reader or keyboard user, I want the rank's explanation to be available to me too, so that it isn't only for people who hover with a mouse.
28. As a reviewer on a phone, I want the rank to make sense without its tooltip, because tooltips don't open on touch screens.
29. As an Applicant, I want ranks and counts to be invisible to me, as every other matching result is.
30. As the owner, I want Applications from before this change to be ranked after one fill, so that existing Jobs work without a Re-check.
31. As a maintainer, I want the ranking rule in one place in the API, so that the coming pagination can use it unchanged.
32. As a maintainer, I want the label code and its cutoffs deleted, so that nobody has to maintain numbers that nothing uses.

## Implementation Decisions

**What is ranked**

- Only Applications with the status `active`.
- An active Application gets a rank when both are true:
  1. Its keyword result was made against the Job's current Requirements version, and that result has its counts.
  2. There is something to compare: at least one current Requirement has keywords, or the Application has a score.
- Everything else has no rank: another status, no CV, an unreadable CV, no keyword result, a result of an older version, counts not filled in yet, or a keyword-less Job without a score for this Application.
- A score counts only when its row is `scored` and was made against the current Requirements version. Otherwise it is treated as missing, never as low.

**The order**

1. More must-haves matched.
2. More nice-to-haves matched.
3. Higher score. A missing score comes after every score.

- Two Applications equal in all three share a rank, and the next one skips: 1, 2, 2, 4 *(filled in)*.
- This is the same order as today's weights of 1 and 0.1 would give, because a Job has at most 10 Requirements, so nice-to-haves can never add up to one must-have.
- The rank is worked out over all active Applications of the Job, before any filter.
- The rank itself is never stored: one new Application can move everyone.

**Shared package**

- A new pure function next to the one that decides the "Missing must-have" marker: from a list of Requirements and their keyword results it returns how many must-haves and how many nice-to-haves matched. A Requirement without keywords is not counted.
- A second one gives the totals for a list: how many must-haves and nice-to-haves have keywords.
- The tooltip texts are pure functions here too, since the web app has no unit tests of its own.
- Deleted: the bands, the two cutoffs, the module that words the bands and scoring states, and the module behind "Sort by score", each with its tests. The scorer and its weights stay: the overall score is the tie-break.

**Database**

- The stored keyword result of an Application gets two whole-number columns: must-haves matched and nice-to-haves matched.
- Both can be empty, and a check allows only "both empty" or "both 0 or more". Empty means "not filled in yet" and reads as no rank, never as 0.
- They are written together with the results, in both places that write them: the submit and the Re-check.
- A one-off SQL script fills in existing rows from their saved results and the Requirements version each was checked against. It is safe to run again and changes only rows that are empty.
- Nothing else in the schema changes. The per-Requirement scores stay stored although nothing on screen reads them.

**API**

- The board payload, which the table is built from, changes:
  - Each card loses its score and scoring state, and gets `matchRank`: null, or the rank with its two matched counts.
  - The board gets one `matchRank` object: the Job's two totals and whether a Re-check is needed. It is null when the Job has no current Requirements.
- "A Re-check is needed" means: at least one active Application with a readable CV has no keyword result, or one from an older version. This is the rule Re-check already uses for its keyword step, limited to active Applications.
- The API works out the ranks in the pipeline feature, in one pure function that takes the rows and returns the ranks. The number of queries stays fixed per board, never one per card, and a Job without Applications makes none of them.
- The raw score no longer leaves the API.
- The detail payload loses the per-Requirement bands and keeps only the version and state of the embedding match. Nothing on screen shows them. They stay because the end-to-end tests use them to know that scoring worked *(filled in)*.
- No new route and no new permission: every Member who can see the board sees the ranks. No public route returns a rank, a count or a total.

**Web**

- The Match rank column comes right after Candidate *(filled in)*. It is sortable from its header, best first on the first click. "–" stays last in both directions, as the Rating column already does for no ratings.
- The column is left out when the board's `matchRank` is null.
- "Sort by score" and its hidden column are removed. The board view shows no rank.
- Texts:

| Where | Text |
|---|---|
| Rank number | "4/5 must-haves · 2/3 nice-to-haves" |
| "–", rejected, hired or withdrawn | "Rejected candidates are not ranked." (or "Hired", "Withdrawn") |
| "–", no CV | "No CV." |
| "–", CV unreadable or its reading failed | "CV could not be read." |
| "–", never checked, or against older Requirements | "Not checked against the current requirements.", and for a Member who may run it "Run Re-check in Settings." |
| "–", a score or the counts are missing | "Ranking isn't available for this CV yet." |
| Header | "A guide, not a verdict." |
| Header, a Re-check is needed, Member may run it | "Requirements changed. Run Re-check in Settings." |
| Header, a Re-check is needed, Member may not | "Requirements changed." |

- In the rank tooltip, a half whose total is 0 is left out. When both are 0, the number has no tooltip.
- "–" says why in a tooltip of its own, the first reason of the table that applies. The API sends the reason with each card (`notRankedReason`). *Changed on 2026-12-30: at first "–" had no tooltip and only the header explained the one case a Member can act on. The owner wanted the reason on the candidate.*
- The header tooltip follows the pattern of the Highlighted question columns, because a button can't contain another button. Every tooltip's text is also given to screen readers.
- The candidate sheet loses the "Topic match" lines, the note under them, and "Scoring…" / "Not scored: …". The keyword lines, "CV could not be read" and the marker stay as they are.

**Docs**

- Add **Match rank** to the glossary. Avoid: score, rating, grade.
- Update the schema doc, the feature guides for the pipeline, embedding match, the candidate table and the candidate sheet, the backlog's Layer 3 and pagination items, and the line in ADR-0008 that says bands leave the API.
- Add a note at the top of the Layer 3 spec that points here.

**Release order**

The steps to follow, with their commands, are in [ticket 05](issues/05-end-to-end-test-and-docs.md), "Release".

1. Add the two columns to production. The old API keeps working, because both may be empty.
2. Release the web app, then the API.
3. Run the fill script once. Until then, Applications from before the release show "–".
4. Run the re-embed command, if production has an embedder.
5. A rollback goes the other way: the API first, then the web app. After the next release, empty all counts, then run the fill script and the re-embed command again.

*Corrected on 2026-12-30, while building:*

- *Step 2 said "the API and the web app". The web app of before reads the Requirements of a candidate's embedding match without a fallback, and the new API doesn't send them, so opening a scored candidate would fail. The new web app works with the old API: it only has no Match rank column yet.*
- *Step 4 is new: this release also changes `CHUNKER_VERSION` to 3, and scores of two versions don't compare.*
- *Step 5 said that running the script again is enough. It isn't: a Re-check by the old API leaves the old counts beside new results, and the script changes only empty rows.*

The production steps are the owner's to approve, one by one.

## Testing Decisions

A good test here goes through what a caller sees (a payload, a saved row, a text on the page) and never through a private function or the order of internal calls. Every seam below already exists.

1. **The pipeline service's board, with its in-memory fake repository. This is the main seam.** It covers each ranking rule: must-haves before nice-to-haves, the score as tie-break, a missing score last among equals, equal Applications sharing a rank and the next one skipping, each reason for having no rank, a score of an older version ignored, a keyword-less Job ranked by score, the totals, whether a Re-check is needed, no `matchRank` without Requirements, another company's and another Job's rows ignored, and the fixed number of queries. Prior art: the board spec's tests of the marker and the match scores.
2. **The submit and Re-check service specs, with their fakes.** The saved keyword result carries the right counts, a keyword-less Requirement is not counted, and the public routes return none of the new names. Prior art: the tests that pin `missedMustHave` and the ones that check public payloads.
3. **The shared package's unit tests.** The matched counts, the totals and the tooltip texts. Prior art: the tests of the marker's rule.
4. **The end-to-end suite.** One new test: Applications with different keyword matches show the right ranks, sorting by the header orders them with "–" last, and after the Requirements change the ranks are "–" until a Re-check. The existing tests that read "Topic match" or "Not scored" are changed to check the ranks or the detail's state instead.

The fill script is not covered by a release run. Check it on a local database: rows from before the change get the same counts that a Re-check would write, and a second run changes nothing.

End-to-end tests run only before `main` is pushed, as the owner asked. `pnpm check` runs after every change.

## Out of Scope

- Pagination of the candidate list (backlog). The two columns are there so that it can sort in the database later.
- Showing the rank on the board card or in the sheet.
- Saying elsewhere in the product that the rank is only a suggestion (backlog).
- Checking the rank against real hiring decisions, and storing the rank at the time of a decision (backlog).
- Changing the embedding model, the chunking, the weights or the keyword matcher.
- Running a Re-check automatically after a Requirements edit.
- Layer 4.

## Further Notes

**Evidence.** 38 software CVs and two Jobs, compared with the marks (1.00 is the same order):

| Ranked by | Front-end Job | Back-end Job | Right people in the top 10 (front-end / back-end) |
|---|---|---|---|
| Score alone (today) | 0.84 | 0.78 | 6 / 8 |
| Keywords, then score | 0.93 | 0.91 | 9 / 9 |
| The same, with one keyword per Requirement | 0.89 | 0.84 | 8 / 8 |

**Its limits.** Claude made the marks, from the same CV text the keywords are matched on, so they may favour keywords. With 38 CVs the lead could still be chance. The owner chose on 2026-12-30 to ship and measure later.

**Known weaknesses.** Someone is always number 1, even when nobody fits. Poor keywords give a poor rank. The embedding compares topics, not depth of experience. In a Job without keywords, an Application whose scoring failed shows "–" and the header doesn't explain it, although a Re-check would fix it.

**Before starting.** The working folder holds the owner's uncommitted change that limits scoring to the first 6,000 characters of a CV. It touches the shared embedding module and its tests, which this work changes too. Commit it first, on its own.
