# 12: The upload control keeps good files and reads a CV again

**What to build:** Dropping several files at once only shows its message: the file already uploaded stays, on screen and in the form. A CV whose reader could not be loaded, or that ran out of time, is read again, so the Application isn't marked "CV could not be read". Findings A-40 and A-29, one commit each, A-40 first. Spec stories 26, 27, 28.

A-29:

- A read reports why it failed: the reader could not be loaded, time ran out, or the file is broken. The first two are retried once at "Try again" and once at Send, inside the existing 5-second wait. A broken file is not retried.
- "Try again" only shows when the upload failed. A CV that uploaded well but was not read gets its second read at Send.
- A retry at "Try again" fills empty answers as a first read does. A retry at Send only supplies the CV text and never changes answers that are being sent.
- The reason stays in the browser. The submit's shape does not change.

A-40 is about a drop refused for having several files. A single wrong file that replaces a good one keeps today's behaviour, where the page and the form are both cleared.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Upload a file for a question, then drop two at once: the message shows, the file stays visible, and it is the one the company receives
- [ ] Block the reader's download, pick a CV, unblock, Send: the Application has the CV's text
- [ ] The same with a failed upload and "Try again": the text is read and empty answers are filled
- [ ] A retry at Send changes no answer, and Send never waits more than 5 seconds for it
- [ ] A broken file is read once only
- [ ] A CV that was removed or replaced is never read again
- [ ] ADR-0006 has a short note on the one retry, in the same commit
- [ ] Browser check of the above, with results and the browsers used recorded below. The audit measured the recovery in Chrome only; check Safari and Firefox if available
