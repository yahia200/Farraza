# 09: Recover from upload problems without starting over

**What to build:** An Applicant whose upload fails or is slow can fix it from the progress screen: try one file again, go back to the answers, or pick a file again that has disappeared. Spec: "Upload on Send", stories 38, 39, 41 and 43.

**Blocked by:** 08

**Status:** resolved

- [x] A failed file shows its reason and "Try again" on the progress screen, which stays open instead of returning to the form. "Try again" uploads what is missing and then sends the application, with no second Send
- [x] "Back to my answers" stops the current upload and returns to the form. Answers and finished files are kept, and the next Send doesn't upload those again
- [x] A file that can't be read any more (moved, changed or deleted since the pick) clears its answer, leads back to its question and asks for it again, with a message that says why
- [x] Closing or reloading the page while files upload shows the browser's own warning. It is gone once the application was sent or the Applicant went back
- [ ] "Too many uploads" and "This job just stopped accepting applications" are shown as they are, and keep the answers
- [x] End-to-end tests: one failed upload tried again without a second upload of the others, and going back in the middle of an upload and sending again. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [x] The look and motion were checked in the browser pane, and the guide for uploads is updated
- [x] `pnpm check` passes

## Comments

- The open boxes describe what the running page does. The code and the end-to-end tests are written, but nobody has seen them run. The guide for uploads is updated; its box is open because of the browser pane check, which is done after the merge.
- **"Try again" uploads every file that is still missing,** whichever file's button is pressed, because the application needs them all.
- **A file that can't be read any more ends the Send at once.** All files are checked before the first upload, and a file again when its upload gets no answer.
- **A change to a file is seen by its time.** Chromium compares it by the second (from memory, not looked up), so a change within the second of the pick is missed. Safari and Firefox were not tried.
- **"Too many uploads" and "This job just stopped accepting applications"** lead back to the form with the message by the buttons, as a refused submit does. The next files are not asked for.
- The browser's warning on closing also shows while the application itself is being sent.
- "Back to my answers" is gone from "Sending your application…" on, also during what may be left of the 5 seconds for the CV text.
- From the browser check of ticket 08: an upload's failure no longer names a status code, and its reason wraps on a phone.
- A CV text that is ready before the uploads are done is used, also after the 5 seconds (ADR-0006).
- After the code review (2026-12-31): Skip on an optional question whose upload failed leaves it without the file, so the next Send neither uploads nor sends it. With an optional CV, the answers it filled in and nobody changed go too, as with Remove. A picked file that didn't fail stays when Skip is pressed.
- Checked in the browser pane on 2026-12-31, after the fixes from the code review, at 375 px and on a wide screen. Seen: "Try again" uploads only what is missing and then sends; going back after a failure and in the middle of an upload; a replaced file; Skip on a failed file, also on the last question; the focus and the closing warning in every step; "Too many uploads" after 20 links, with the answers kept. The stored application held exactly the files that were left.
- The file that disappears was simulated: its read was made to fail in the page. No file was really deleted.
- **Closed with one open box:** "This job just stopped accepting applications" was not seen. It takes the same way through the code as "Too many uploads".
