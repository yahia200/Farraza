# 09: Recover from upload problems without starting over

**What to build:** An Applicant whose upload fails or is slow can fix it from the progress screen: try one file again, go back to the answers, or pick a file again that has disappeared. Spec: "Upload on Send", stories 38, 39, 41 and 43.

**Blocked by:** 08

**Status:** ready-for-agent

- [ ] A failed file shows its reason and "Try again" on the progress screen, which stays open instead of returning to the form. "Try again" uploads what is missing and then sends the application, with no second Send
- [ ] "Back to my answers" stops the current upload and returns to the form. Answers and finished files are kept, and the next Send doesn't upload those again
- [ ] A file that can't be read any more (moved, changed or deleted since the pick) clears its answer, leads back to its question and asks for it again, with a message that says why
- [ ] Closing or reloading the page while files upload shows the browser's own warning. It is gone once the application was sent or the Applicant went back
- [ ] "Too many uploads" and "This job just stopped accepting applications" are shown as they are, and keep the answers
- [ ] End-to-end tests: one failed upload tried again without a second upload of the others, and going back in the middle of an upload and sending again. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [ ] The look and motion were checked in the browser pane, and the guide for uploads is updated
- [ ] `pnpm check` passes
