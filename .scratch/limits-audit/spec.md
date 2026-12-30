# Tighter limits and fewer requests

Status: ready-for-agent

Comes from the audit in [report.md](report.md) and the grilling session of 2026-12-25 that followed it. Farraza has no users yet, so limits can be lowered without breaking anyone's forms, answers or files.

## Problem Statement

Some limits are far larger than real hiring needs. A new long-answer Question starts at 5,000 characters, and a file Question may accept several kinds of file with one size limit of up to 200 MB, so a document can be as large as a video.

Some pages also make more API requests than they need. The API is billed per request and scales to zero, so each extra request costs money and can wake a cold server. A Member rating one Application on several Criteria sends about seven requests per click.

## Solution

Limits that fit what applicants really send, with each kind of file limited on its own. The same screens with fewer API requests and database reads. Ratings are saved with one button press.

## User Stories

1. As a recruiter, I want a new long-answer Question to start at 1,500 characters, so that applicants are not invited to write pages.
2. As a recruiter, I want to raise a long-answer limit up to 5,000 characters, so that I can ask for a longer answer when I need one.
3. As a recruiter, I want a clear message when I set a long-answer limit above 5,000, so that I know the allowed range.
4. As a recruiter, I want to add a Question that takes a document, an image, a video or an audio file, so that I can ask for exactly what I need.
5. As a recruiter, I want each file Question to accept one kind, so that its size limit means something.
6. As a recruiter, I want to ask for two kinds of file by adding two Questions, so that I can still collect both.
7. As a recruiter, I want a document Question to start at 5 MB and go up to 20 MB, so that it matches what documents really weigh.
8. As a recruiter, I want an image Question to start at 10 MB and go up to 20 MB, so that phone photos fit.
9. As a recruiter, I want a video Question to start at 100 MB and go up to 100 MB, so that a short phone video fits.
10. As a recruiter, I want an audio Question to start at 10 MB and go up to 25 MB, so that a voice answer fits.
11. As a recruiter, I want changing a Question's kind to update a size I never touched, so that I don't have to fix it by hand.
12. As a recruiter, I want a clear message naming the allowed range for the chosen kind, so that I can correct the size.
13. As an Applicant, I want to see which kind of file and what size a Question takes, so that I upload the right one.
14. As an Applicant, I want my application with several files to submit quickly, so that I am not left waiting.
15. As an Applicant, I want the same clear messages when an upload is incomplete or the wrong format, so that I can fix it.
16. As a recruiter, I want a video or audio answer to keep playing and seeking for up to an hour, so that I can watch and pause it.
17. As a Member, I want documents, images and downloads to keep short-lived links, so that leaked links expire quickly.
18. As a Member, I want to choose an overall Rating and Criterion scores and then press Save, so that nothing is sent until I am done.
19. As a Member, I want the Save button disabled when nothing changed or no overall is chosen, with the reason in a tooltip, so that I know what is missing.
20. As a Member, I want my saved Rating shown again if saving fails, with a message, so that I know it was not stored.
21. As a Member, I want closing the Application without saving to discard my unsaved choices, so that the behaviour is predictable.
22. As a recruiter, I want to tick several Highlighted questions and have them saved when I close the picker, so that the list reloads once.
23. As a recruiter, I want a failed Highlighted question save to restore the previous ticks with a message, so that the screen shows the truth.
24. As a recruiter, I want the candidate list to open without a separate request for the picker's choices, so that it loads faster.
25. As an interviewer, I want to keep not seeing the picker, so that my view is unchanged.
26. As a Member, I want opening an Application to need one request less, so that it opens faster.
27. As a Member, I want the company overview to show the same lists and totals with fewer database reads, so that it stays fast.
28. As a recruiter, I want the Re-check button to be ready after one request, so that the Settings tab feels quick.
29. As a visitor who is not signed in, I want the public pages to load without asking the API who I am, so that the Login button appears at once.
30. As a signed-in User, I want public pages to keep showing the Dashboard button, so that nothing changes for me.
31. As a visitor who is not signed in, I want a dashboard address to send me to sign-in, so that the behaviour is unchanged.
32. As the owner, I want starting Google sign-in limited to 20 tries per 10 minutes per visitor, so that it cannot be used to write rows freely.

## Implementation Decisions

**Limits**

- The long-answer maximum becomes 5,000 and the builder's starting value 1,500. Existing Questions keep their number.
- A file Question stays one question type with a list of kinds, which must now hold **exactly one**. The builder's add-question menu offers Document, Image, Video and Audio as four choices, and switching kind stays possible on the Question.
- Suggested and maximum sizes are per kind, and both live with the shared file rules, so the form schema, the builder and the server agree:

  | Kind | Suggested | Maximum |
  |---|---|---|
  | Document | 5 MB | 20 MB |
  | Image | 10 MB | 20 MB |
  | Video | 100 MB | 100 MB |
  | Audio | 10 MB | 25 MB |

- Video and audio keep their length limit as today.
- Already published form versions are not re-validated. Test data holding a mixed-kind Question or an over-limit number must be corrected before that form can be saved again. No migration is written.
- The database documentation is updated wherever it states the old ranges.

**Sign-in and playback**

- Starting a Google sign-in is limited to 20 per 10 minutes per visitor, like the other sign-in routes.
- A view link for video or audio lasts 1 hour, decided from the file's content type, and the response reports the real lifetime. Every other link stays at 5 minutes.

**Fewer requests and reads**

- With no session cookie, the web app treats the visitor as signed out without calling the API, both for the current user and for their companies. A cookie that is present but stale still goes to the API.
- The pipeline board response also carries the Highlighted question choices, taken from the latest published form, for Members who can manage Jobs and nothing for others. The candidates page stops reading the form.
- The application detail response carries the viewing User's id, and the web app stops asking for the current user when opening an Application.
- The company overview asks for a total only when that list is full (otherwise the total is the number of rows), asks whether any Job exists only when none is open, and reads open Jobs once. What it shows does not change.
- The Re-check status response also carries the count of Applications needing a Re-check when no run is active. The count is not computed on polls during a run, and the polling interval does not change.
- At submit, files are checked in parallel, keeping the order of errors. The leading-bytes read also supplies the total size, replacing the separate metadata call. **Verify first** from the installed storage library's types and the storage provider's documentation that a ranged read reports the total size; if that cannot be confirmed, keep both calls and only parallelise.

**Rating and picker**

- Ratings are collected in the panel and sent together with a Save button, using the existing save request, which already accepts several Criteria at once. The disabled reason goes in a tooltip, following the repo's existing convention.
- The picker sends its list once, when it closes, and only if it changed.

No database schema change.

## Testing Decisions

A good test checks what a caller can observe (accepted or rejected input, the response, which messages come back), not how it is done inside. No new test setup is added.

- **Shared package tests:** the long-answer maximum; exactly one kind per file Question; suggested and maximum size per kind, including the values just inside and just outside each maximum. Prior art: the existing file and form field tests.
- **API service tests** (real service and policies, in-memory fake repository): picker choices on the board by role; viewer id on the application detail; overview results unchanged while unneeded counts are not asked for; status with and without a count; submit-time file checks, including a missing object, a size mismatch, a wrong format and error order. Skipping reads is asserted on the fake only where that is the behaviour being bought. Prior art: the existing overview, pipeline, applications and recheck specs.
- **Existing storage tests:** 1-hour lifetime for video and audio view links, 5 minutes otherwise.
- **Manual browser check:** builder starting values and the four file choices, the Save button and its tooltip, the picker saving on close, and no API call for a signed-out visitor. The web app has no tests.
- The Google sign-in limit is a single route setting and gets no automated test.

## Out of Scope

- The possible Re-check stall under scale to zero: noted in the feature backlog, to be tested first.
- The Application limit (planned with tiers) and the Edit limit, which stays 100.
- The CV text cap, which stays 50,000.
- Queue event log length, connection pool size, logo upload size.
- Slower Re-check polling, new indexes, board paging, cleanup of abandoned uploads.

## Further Notes

- Request and query counts in the audit were read from the code, not measured.
- The video and audio playback failure after 5 minutes is inferred and untested; the longer lifetime is applied anyway.
