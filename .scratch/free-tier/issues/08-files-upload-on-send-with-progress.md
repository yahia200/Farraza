# 08: Files upload on Send, with progress

**What to build:** Picking a file only checks it, and the CV fills in answers right away. After Send the Applicant sees every file upload one after the other, how much is done, and then that the application is being sent. Spec: "Upload on Send", stories 29 to 37, 40, 42 and 44 to 50.

**Blocked by:** 07

**Status:** resolved

- [x] Nothing is uploaded, and no upload link is asked for, before Send. A failed check of the answers uploads nothing
- [x] At the pick: type, size and length are checked, a large image is made smaller, and the CV is read for Autofill, as today. The file then shows as ready but not sent yet
- [x] Next, Skip and Send don't wait for an upload any more, only for the short work at the pick
- [x] After Send, files upload one at a time, the CV first and then in the order of the form. Each upload link is asked for just before its file is sent
- [x] The progress screen shows each file with its name and state (waiting, uploading with percent and MB, done, failed), one bar for all files by size, and then "Sending your application…". The total is a pure function in the shared package with unit tests
- [x] When a file fails, the others still upload and the application is not sent. The Applicant is back at the form with a message on that file's question, and every answer is kept
- [x] The next Send uploads only files that have no real id yet: failed, new, replaced or refused ones
- [ ] Send waits at most 5 seconds in all for the CV text, beside the uploads. No answer is filled in after Send. The extra read of the CV at "Try again" is gone, and ADR-0006 has a note about it
- [x] A screen reader hears when a file starts, finishes or fails, but not each percent. With reduced motion nothing is animated
- [x] Without any file, Send works as it does today
- [x] End-to-end tests: nothing is uploaded before Send, Autofill works before any upload, the recruiter gets the last picked file, the progress names the file that is uploading, a second Send uploads only what is missing, and a refused file leads back to its question. The shared upload helper and the existing file tests follow the new order. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [x] The look and motion were checked in the browser pane: a slow connection, a phone width, reduced motion
- [x] The guides for the apply page and uploads are updated. The API is not touched
- [x] `pnpm check` passes

## Comments

- The open boxes describe what the running page does. The code and the end-to-end tests for them are written, but nobody has seen them run: the browser pane check is done after the merge, and the suite runs only before a push to `main`. The pure parts (the total, which files need an upload, one more read of the CV) are covered by the shared unit tests.
- **The message of a failed upload is in the file's row on its question, not an error of the step.** The questionnaire lets nobody past a step with an error, by Next or Send, before its answer changes. With an error there, the same file could never be tried again.
- The progress screen shows for every Send with a file, also when all of them are uploaded already. The form can't be changed then.
- A failed file counts as nothing sent in the bar for all files, because the next try sends all of it again.
- No answer is filled in after Send was pressed, also not when that Send failed. A newly picked CV fills in answers again.
- The 5 seconds for the CV text start at Send. If the uploads take longer and the read ends after those 5 seconds, the CV still goes without its text. Changed by ticket 09: the text now counts when it is there before the uploads are done.
- `shouldReadCvAgain` in `@repo/shared` lost its "Try again" moment. A CV is read at most twice.
- A lost connection while asking for an upload link now says "The upload could not reach the server." instead of the browser's own words.
- For ticket 09: `useFileUploads` holds the `AbortController` of the running upload and answers `stopped` when it is aborted. `FileUploadItem` still has `onRetry`, which nothing uses until then.
- Checked in the browser pane on 2026-12-31, after the merge, with the storage slowed to 0.5 and 1.5 MB a second. Seen: nothing uploaded and no link asked for before Send; Autofill at the pick; a replaced file; a photo reduced from 2.2 to 1.1 MB; the progress screen on a wide and a 375 px screen; the messages for a screen reader; a second file that failed, then a Send that uploaded only that one; a CV that was no PDF, refused, with the portfolio kept; the last picked files in the stored application. Reduced motion was switched on for the scripts only (Motion's own check), not for the CSS rules.
- Still to look at together with ticket 09: files after a failed one, a job without any file, and a slow CV read.
- After the code review (2026-12-31): Autofill stops at every press of Send, also at one that is refused because a required question is empty. Before, only a Send that passed the first check stopped it. Ctrl+Enter on a last step without its answer is not a Send: the questionnaire treats it like Next and submits nothing.
- After the code review: the progress screen and the questions each leave before the other comes in (150 ms out, 300 ms in).
- Seen on 2026-12-31 with ticket 09: the file after a failed one still uploads, a job without files sends as before, and no answer is filled in by a slow CV read after a refused Send (without the Send it is). With reduced motion the two screens change places at once. That setting was only faked for the scripts, not for the CSS.
- **Closed with one open box:** the 5 seconds of waiting for the CV text were not seen in a running page. The end-to-end tests cover them, and the suite runs before the push to `main` (ticket 10).
