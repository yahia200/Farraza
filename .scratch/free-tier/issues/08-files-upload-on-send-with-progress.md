# 08: Files upload on Send, with progress

**What to build:** Picking a file only checks it, and the CV fills in answers right away. After Send the Applicant sees every file upload one after the other, how much is done, and then that the application is being sent. Spec: "Upload on Send", stories 29 to 37, 40, 42 and 44 to 50.

**Blocked by:** 07

**Status:** ready-for-agent

- [ ] Nothing is uploaded, and no upload link is asked for, before Send. A failed check of the answers uploads nothing
- [ ] At the pick: type, size and length are checked, a large image is made smaller, and the CV is read for Autofill, as today. The file then shows as ready but not sent yet
- [ ] Next, Skip and Send don't wait for an upload any more, only for the short work at the pick
- [ ] After Send, files upload one at a time, the CV first and then in the order of the form. Each upload link is asked for just before its file is sent
- [ ] The progress screen shows each file with its name and state (waiting, uploading with percent and MB, done, failed), one bar for all files by size, and then "Sending your application…". The total is a pure function in the shared package with unit tests
- [ ] When a file fails, the others still upload and the application is not sent. The Applicant is back at the form with a message on that file's question, and every answer is kept
- [ ] The next Send uploads only files that have no real id yet: failed, new, replaced or refused ones
- [ ] Send waits at most 5 seconds in all for the CV text, beside the uploads. No answer is filled in after Send. The extra read of the CV at "Try again" is gone, and ADR-0006 has a note about it
- [ ] A screen reader hears when a file starts, finishes or fails, but not each percent. With reduced motion nothing is animated
- [ ] Without any file, Send works as it does today
- [ ] End-to-end tests: nothing is uploaded before Send, Autofill works before any upload, the recruiter gets the last picked file, the progress names the file that is uploading, a second Send uploads only what is missing, and a refused file leads back to its question. The shared upload helper and the existing file tests follow the new order. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [ ] The look and motion were checked in the browser pane: a slow connection, a phone width, reduced motion
- [ ] The guides for the apply page and uploads are updated. The API is not touched
- [ ] `pnpm check` passes
