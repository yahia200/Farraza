Status: resolved (tickets 01 to 09 in `issues/` resolved; 10, the release, and 11, dropping the table, are open and the owner's)

# Fit more into the free tier

Written on 2026-12-31 from the decisions of the same day ([decisions.md](decisions.md)). Marked _(filled in)_: details Yahia was not asked about one by one. The tickets are in `issues/`.

Related: [ADR-0006](../../docs/adr/0006-cv-text-extracted-in-the-browser.md) (the CV is read in the browser), [ADR-0008](../../docs/adr/0008-embeddings-behind-an-embedder-interface-and-stored-as-real-arrays.md), [ADR-0010](../../docs/adr/0010-workers-ai-in-production-and-scoring-inside-requests.md), [ADR-0011](../../docs/adr/0011-cv-vectors-are-not-stored.md) (CV vectors are not stored), and the glossary entries **CV**, **CV text**, **Autofill**, **Attachment**, **Requirement**, **Match rank** and **Edit limit**.

**What this replaces.** ADR-0008's stored CV vectors, as ADR-0011 already says. In ADR-0006, the extra read of the CV at "Try again" on a failed upload (see "Upload on Send"). No other ADR is contradicted.

## Problem Statement

Farraza runs on free plans, and two of their limits are close:

- **The database can only be awake about 400 hours a month.** Each separate visit wakes it, and it then stays awake for 5 minutes. The public pages ask it again every hour even when nothing changed, and an Applicant wakes it once when picking a file and often again at Send. By a simulation that allows about 50 Applications a day.
- **Storage fills up with data nobody looks at.** CV vectors take about 107 of the roughly 114 KB an Application needs in the database, so 1 GB holds about 9,400 Applications. Files share 10 GB, and one video question can take 100 MB for each Applicant.

There is also a bug that the hourly refresh hides. When the reply to a save gets lost, a new Job title, Company name, color or logo can be saved while the public page keeps showing the old one.

## Solution

Four changes, each of which can ship on its own:

1. **Public pages stay cached for a week.** Edits still show at the next load, now also when the reply to the save was lost.
2. **Lower file size limits:** 25 MB for video, and 10 MB for documents and images.
3. **CV vectors are not stored.** Scoring makes them, saves the score and drops them. Vectors of old Requirements versions are deleted too. The Match rank does not change.
4. **Files upload only when the Applicant presses Send**, with clear progress for each file. Autofill from the CV keeps working as soon as the file is picked.

By the same simulation the ceiling becomes about 220 Applications a day, and 1 GB would hold very roughly 150,000 Applications. Neither number is measured.

## User Stories

### Public pages

1. As an Applicant, I want a Job's page to show its current title and description when I open it, so that I apply for the right thing.
2. As an Applicant, I want a closed Job's page to say so at my next visit, so that I don't fill in a form for nothing.
3. As a manager, I want a new Job title or description to show publicly at the next load, so that a longer cache changes nothing for me.
4. As a manager, I want that also when the reply to my save got lost, so that the public page never keeps an old text for a week.
5. As an owner or admin, I want a new Company name, color or logo to show publicly at the next load, also when the reply got lost.
6. As a manager, I want to be told that a save may have worked when no reply came back, so that I check before I try again.
7. As a manager, I want what I typed to stay in the form after such a message, so that I can save again.
8. As a Company, I want nobody outside it to be able to clear its cached pages, so that a stranger can't use up the free plan.
9. As a visitor to an address that doesn't exist yet, I want it to work within an hour of being created, so that an early visit doesn't block it for a week.
10. As the owner of Farraza, I want visits to an unchanged page not to wake the database, so that the free hours go to real work.

### File size limits

11. As a manager, I want the form builder to show the new highest size for each kind of file, so that I know what I can ask for.
12. As a manager, I want a new video question to start at 25 MB, so that it is valid without a change.
13. As a manager with an older draft that allows more, I want to be told the allowed range when I save, so that I know what to change.
14. As a manager, I want my published form to keep working as it is, so that nothing breaks while Applicants fill it in.
15. As an Applicant on a form published with the old limits, I want a file that the form allows to be accepted at Send, so that I'm not refused for a rule I wasn't shown.
16. As an Applicant, I want the size limit shown before I pick a file, so that I can prepare a smaller one.
17. As an Applicant with a large phone photo, I want it made smaller automatically, so that a 10 MB limit doesn't stop me.
18. As the owner of Farraza, I want one Applicant not to be able to store 100 MB for a single question on a new form.

### Match scores without stored vectors

19. As a reviewer, I want the Match rank to be the same as before, so that this change is invisible to me.
20. As a manager, I want a Re-check after changing the Requirements to still bring every rank up to date.
21. As a manager, I want the Re-check to keep showing its progress, because it may take longer now.
22. As a manager, I want a Re-check to still update the keyword result when scoring is down, so that people are ranked anyway.
23. As an Applicant, I want my Application to be accepted when a manager changes the Requirements at the same moment.
24. As a manager, I want an Application that arrived during my change to be picked up by the next Re-check.
25. As the owner of Farraza, I want no vector of a CV in the database, so that the storage lasts about 15 times longer.
26. As the owner of Farraza, I want the vectors of old Requirements versions removed, so that editing a Job doesn't add data for good.
27. As a maintainer, I want the re-embed command to still find scores made with an older way of cutting the CV, so that old and new scores are never compared.
28. As a maintainer, I want the change to need no moment where the running API and the database don't fit together.

### Upload on Send

29. As an Applicant, I want my CV to fill in answers as soon as I pick it, so that I don't type what it already says.
30. As an Applicant, I want a wrong type, a file that is too large or a video that is too long refused when I pick it, so that I don't find out at the end.
31. As an Applicant, I want to go on to the next question right after picking a file, so that I never wait in the middle of the form.
32. As an Applicant, I want a picked file to count as my answer to a required question.
33. As an Applicant, I want to see that a picked file is ready but not sent yet, so that I don't close the page too early.
34. As an Applicant, I want to remove or replace a picked file before Send, and only the last one to be sent.
35. As an Applicant, I want to see after Send which file is uploading, how much of it is done and which files are waiting.
36. As an Applicant, I want one bar for all files together, so that I can judge how long it takes.
37. As an Applicant, I want to see when the uploads are done and my application itself is being sent.
38. As an Applicant whose upload fails, I want to try that file again without uploading the others again.
39. As an Applicant, I want to stop the uploads and go back to my answers, so that I'm not stuck behind a slow connection.
40. As an Applicant, I want everything I typed to still be there after a failed or stopped Send.
41. As an Applicant whose file was moved or deleted after I picked it, I want to be asked for it again, with a message that says why.
42. As an Applicant whose file the server refuses, I want to be taken to that question, with the other files kept.
43. As an Applicant, I want a warning when I close the page during the upload, so that I don't lose my application by accident.
44. As an Applicant without any file, I want Send to work as it does today.
45. As an Applicant using a screen reader, I want to hear when a file starts, finishes or fails, but not every percent.
46. As an Applicant who prefers less motion, I want the progress shown without animation.
47. As an Applicant whose CV can't be read, I want to be able to apply anyway.
48. As an Applicant, I want no answer to be filled in after I pressed Send, so that I never send something I haven't seen.
49. As a recruiter, I want to receive exactly the files the Applicant had picked at Send.
50. As the owner of Farraza, I want files of people who never press Send not to be uploaded at all.

## Implementation Decisions

### Order

- Build and ship in the order of the solution. The parts don't depend on each other, with one exception inside part 1: the refresh fixes come before the longer cache, or with it.

### Public pages

- The three cached public reads (the Job page, the Company page and the branding) use Next.js's `weeks` lifetime for something that was found. An unchanged page is read again after a week, and kept for at most 30 days without visits.
- "Not found" keeps the `hours` lifetime. Exactly one lifetime is set per read, as Next.js's "Conditional cache lifetimes" asks.
- Saving a Job's details, saving the Company settings and uploading a logo follow the rule that open, close and publish already use: refresh the public pages after **every outcome except a clear refusal**, and decide that before looking at the outcome. With no reply or a server error they use the softer refresh, so that the manager's own screen is not replaced by an error page.
- A Job's details refresh its own page and the Company's list. Company settings and logo refresh every public page of the Company.
- With no reply, these saves answer with the existing "may have worked" message instead of throwing. The form keeps what was typed.
- "File too large" (413) joins the clear refusals, because a logo upload can answer it and nothing was changed. _(filled in)_
- This closes open finding A-59.

### File size limits

- The highest size a file question may allow becomes 25 MB for video and 10 MB for documents and for images. Audio stays at 25 MB and the CV at 5 MB.
- The suggested size of a new video question becomes 25 MB. The other suggestions already fit.
- Published form versions are not changed or checked again. They keep their limits until the form is published again.
- **The document limit is used in a second place:** at Send, the API reads a whole file to recognise some Word files, but only up to the highest document size. If that followed the new limit, a valid Word file of 10 to 20 MB would be refused on an older form. That check gets its own fixed limit of 20 MB.
- The demo data and the tests that use 100 MB for video move to the new limit, except tests that are about older published forms.

### Match scores without stored vectors

- Scoring always makes the CV's vectors from the CV text, compares them, saves the score and keeps nothing else of them. The part that decided whether stored vectors were still usable goes away, with every read and write of the CV vectors table.
- What the scoring service promises its callers stays the same: the same outcomes, the same time limits, and a score is still never replaced by a worse one.
- **Schema change:** the match score row gets an optional number, the chunker version that made the score. It is set when the row is `scored` and empty otherwise.
- The re-embed command finds old scores by that number instead of through the CV vectors. A `scored` row without the number counts as old, so a row that was missed gets scored again rather than trusted. _(filled in)_ Its report no longer counts cleared CV vectors.
- **Old Requirement vectors** are deleted when a new Requirements version is saved, in the same transaction, for every older version of that Job. This also covers a Job whose Requirements were emptied. _(filled in)_
- **A run that was already working with the older version** must end normally: it uses the vectors it has in memory when the stored ones are gone, instead of failing with "no vector for a Requirement". After storing vectors, it deletes them again if its version is no longer the current one. In a very small window a few can still stay behind until the next save; that is accepted. _(filled in)_
- The score of such a run belongs to the older version, so the existing Re-check rule picks that Application up.

**Release, in two steps:**

1. Add the new number to the database, then ship the API that no longer uses the CV vectors. Once only that version is running, copy the number from the CV vectors to the existing scores, then empty the CV vectors table and delete the vectors of old Requirements versions. The copy must be checked before the table is emptied. These are scripts that a person runs by hand, like the earlier one for matched counts, and they can be run twice without harm.
2. In a later release, drop the empty table. The release check of the end-to-end tests never agrees to losing data, so it is expected to stop there. That step is `ready-for-human` and can wait, because an empty table costs almost nothing.

Emptying or dropping a table can't be undone. Nobody does either on production without Yahia's explicit yes.

### Upload on Send

- **Picking a file** keeps everything except the upload: the checks of type, size and length, making a large image smaller, and starting to read the CV for Autofill. The file then shows as ready, for example "2.1 MB · uploads when you send".
- **Next, Skip and Send** no longer wait for an upload. They still wait for the short work at the pick (making an image smaller, reading a video's length).
- **What the form holds for a file:** an id that the browser makes up when the file is picked. It has the same form as a real file id, so the shared answer checks and "required" work unchanged. A separate list links each made-up id to the picked file and, once uploaded, to its real file id. _(filled in)_
- A made-up id must never reach the API. Send replaces each one by the real id, and stops with a message if one is missing.
- **Send, in order:** check all answers in the browser; upload the files that have no real id yet; send the application. A failed check uploads nothing.
- **Files upload one at a time**, in the order of the form with the CV first. That makes the progress easy to follow and doesn't split a weak connection. _(filled in)_
- An upload link lasts 5 minutes, so each is asked for just before its file is sent.
- **Progress screen** _(filled in, the look is open)_: it takes the place of the questions during Send. One line for each file with its name and state: waiting, uploading ("42% · 10.5 of 25 MB"), done, or failed with its reason and "Try again". Above them a bar for all files by size, and after the last one "Sending your application…". It is built from the existing file row and shadcn's progress bar, and follows the repo's motion and reduced-motion rules.
- **When a file fails,** the remaining ones still upload, but the application is not sent. "Try again" uploads what is missing and then goes on to send.
- **"Back to my answers"** stops the current upload and returns to the form. Finished uploads are kept. _(filled in)_
- **A second Send** uploads only files without a real id: new, replaced, failed or refused ones. This matters because a visitor gets 20 upload links and 5 Sends per 10 minutes, and those limits stay.
- **When the server refuses a file at Send,** its answer is cleared and the Applicant goes to that question, as today. The other files keep their real ids.
- **A file that can no longer be read** (moved, changed or deleted since the pick) clears its answer and asks for it again.
- While files are uploading, closing the page shows the browser's own warning. _(filled in)_
- **CV text:** Send still waits at most 5 seconds for a read that hasn't finished, and may read the CV once more if the reader failed. Both run beside the uploads, so they seldom add waiting. They supply text only and never fill in an answer.
- The extra read at "Try again" on a failed CV upload goes away, because that button now comes after Send. ADR-0006 gets a note about it.
- **The API does not change for this part:** the same routes, bodies, checks and limits.

### Documentation

- The guides for the apply page, uploads, scoring, Re-check and the public form, the database schema docs and the backlog describe today's behavior and change with the part that changes it.

## Testing Decisions

- **A good test here** checks what a person sees or what a caller gets: what the public page shows, which files the recruiter receives, which outcome scoring has, which rows are left. It doesn't check which helper was called.
- **No new test seam.** The three existing ones cover everything, chosen by the repo's own table "Which test a change needs". The web app gets no unit tests, as decided earlier.

**1. End-to-end tests, the main seam**

- _Public pages:_ for each of the three saves, drop the reply and expect the public page to show the change. The A-59 test turns from an open finding into a normal test, and the tests for lost replies to closing and publishing are the pattern. The existing tests for changes that show at once, and for one Company leaving another's pages alone, must stay green.
- _Upload on Send:_ nothing is uploaded before Send; Autofill fills in answers before any upload; the recruiter gets the last picked file; a required file question accepts a picked file; the progress names the file that is uploading; one failed upload can be tried again without a second upload of the others; going back keeps answers and finished files; a file the server refuses leads back to its question, and the others are not uploaded again.
- The existing file tests wait for the word "uploaded" after a pick. They change through the shared helper for uploading.
- _Scoring:_ the existing Re-check tests must stay green unchanged, because they show the rank is the same. New: a Requirements save removes the older versions' vectors, and a submit at the same moment is still accepted.
- The upload limit tests stay as they are.

**2. API service specs on the in-memory repository**

- _Scoring service:_ the specs about reusing stored CV vectors go away. New: every scoring embeds the CV and stores none of it; the chunker version is saved with a score and not with a "not scored"; a run on an older Requirements version whose vectors disappear still ends normally and leaves none behind.
- _Re-embed command:_ finds a score with an older or missing chunker version, and a second run finds nothing.
- _Jobs service:_ saving a new Requirements version removes the older vectors, and a refused save (conflict or Edit limit) removes none.
- _Submit:_ a Word file of 10 to 20 MB that is recognised late is accepted on a form version that allows it.

**3. Unit tests of the shared package**

- The rule for refreshing public pages, with 413 as a refusal.
- The size range of each kind of file, at the limit and one above.
- The pure parts of Send: which files still need an upload, replacing made-up ids by real ones (and refusing when one is missing), and the total progress from the sizes and what was sent.

**By hand in the browser pane:** the look and motion of the progress screen, with a slow connection, on a phone width and with reduced motion. The cache lifetime itself has no automatic test; check it once by reading the code against the Next.js docs.

## Out of Scope

- Neon's maximum size. It is already set to 0.5 CU by hand.
- The limit of 200 Applications per Job. It belongs to the Job tiers work in the backlog.
- Any limit on open Jobs per Company, or on Applications per day. Both were decided against or not suggested.
- Deleting uploaded files that no Application uses. Uploading on Send makes them rare but not impossible.
- Continuing an upload where it stopped, or keeping picked files after the page is closed.
- Finding A-30: after a lost reply to Send, a second Send still says that the CV couldn't be attached.
- Finding A-41: a Re-check while the embedder is down replaces older scores by "not scored". The Match rank then still works from the keyword result.
- Shrinking videos in the browser.
- A button to refresh public pages by hand. After a change made straight in the database, saving the Job or Company in the app does it.
- Changing how scores are calculated.

## Further Notes

- **Re-checks get slower.** How much on Cloudflare has not been measured. Requirements lock at 100 Applications, so one change concerns at most 99 CVs, about 100 to 200 of the 10,000 free neurons a day.
- **All numbers are estimates.** The Applications a day are simulated for 10 active Jobs, 5 page views per Application, an hour of dashboard use a day and a database that stays at its smallest size. Storage comes from a local measurement with random vectors.
- **After release,** compare Neon's awake hours for a month with the simulation before deciding on anything further.
- **Vercel's free plan** is for non-commercial use only by its terms, as an earlier check found. No change here helps with that.
- References: Next.js's bundled docs for `cacheLife` ("Preset cache profiles", "Conditional cache lifetimes"), `updateTag` and `revalidateTag` ("Client cache behavior"); [Neon plans](https://neon.com/docs/introduction/plans); [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/); [MDN, `beforeunload`](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event) (not opened in this session).
