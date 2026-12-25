# 12: The upload control keeps good files and reads a CV again

**What to build:** Dropping several files at once only shows its message: the file already uploaded stays, on screen and in the form. A CV whose reader could not be loaded, or that ran out of time, is read again, so the Application isn't marked "CV could not be read". Findings A-40 and A-29, one commit each, A-40 first. Spec stories 26, 27, 28.

A-29:

- A read reports why it failed: the reader could not be loaded, time ran out, or the file is broken. The first two are retried once at "Try again" and once at Send, inside the existing 5-second wait. A broken file is not retried.
- "Try again" only shows when the upload failed. A CV that uploaded well but was not read gets its second read at Send.
- A retry at "Try again" fills empty answers as a first read does. A retry at Send only supplies the CV text and never changes answers that are being sent.
- The reason stays in the browser. The submit's shape does not change.

A-40 is about a drop refused for having several files. A single wrong file that replaces a good one keeps today's behaviour, where the page and the form are both cleared.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Upload a file for a question, then drop two at once: the message shows, the file stays visible, and it is the one the company receives
- [x] Block the reader's download, pick a CV, unblock, Send: the Application has the CV's text
- [x] The same with a failed upload and "Try again": the text is read and empty answers are filled
- [x] A retry at Send changes no answer, and Send never waits more than 5 seconds for it
- [x] A broken file is read once only
- [x] A CV that was removed or replaced is never read again
- [x] ADR-0006 has a short note on the one retry, in the same commit
- [x] Browser check of the above, with results and the browsers used recorded below. The audit measured the recovery in Chrome only; check Safari and Firefox if available

## Comments

### What was checked without a browser

- The rule (which failures, how often) is `shouldReadCvAgain`, tested in `packages/shared/src/cv-read-retry.test.ts`.
- Throwaway Node scripts (not committed) ran the real `readCv` with its libraries' imports blocked and unblocked: `unpdf`, PDF.js alone and `mammoth` each give `reader_not_loaded`, then `readable` once unblocked. A garbage PDF and DOCX give `broken_file`; a file that never finishes gives `timed_out`.
- The same kind of script ran the real `useCvAutofill` with a fake reader and a stubbed React. This is what the ticked boxes rest on: the read at Send returns the text and writes nothing to the form; a running read and the read after it share one limit (measured with a 150 ms limit, not the real 5 s); a broken file is read once; a CV is read at most three times; a removed or replaced CV is not read again, also when it is removed while Send waits.
- Not proved here: that the browser and the Next.js bundle download a failed chunk again. Only the steps below show that.

### Steps for the browser check

Setup: the web app on http://localhost:3000, a Job with CV "Optional", one short text Question and one File upload Question (Document). Have a text PDF CV with a name and email in it, a DOCX CV, two small PDFs and a text file renamed to `broken.pdf`. Keep DevTools open on Network. Status after a submit: the `cv_texts` row of that CV, or the candidate sheet ("CV could not be read." shows only when the Job has Requirements).

To find what to block: load the page, pick the PDF CV once and note the scripts that appear at that moment. The largest is PDF.js; the smaller one is unpdf's wrapper. For the DOCX it is mammoth. Block with "Block request URL", then reload the page before each run, because a script that has loaded once is not downloaded again.

1. **A-40.** On the File upload Question upload one PDF, then drop two files at once. Expect "Add one file at a time." with the first file still listed as uploaded. Send. The candidate sheet has that first file. Proves `onReject={setRejection}` in `upload-control.tsx`.
2. **A-40, unchanged part.** Upload a good file, then drop one file of a wrong type. Expect the message and no file, and Next treats the step as unanswered. Proves `onPick?.(null)` under `if (problem)` in `send`, and `onChange(null)` at its start.
3. **A-29, Send.** Block the PDF.js script, reload, pick the PDF CV. It uploads and nothing is filled in. Fill in the form, leaving the optional text Question empty, unblock, Send. Expect a second request for the script, status `readable` with text, and the typed answers unchanged on the sheet. Proves `takeReadAgain("send")` in `use-cv-autofill.ts` and `getResolvedPDFJS()` in `cv-reader.ts`.
4. Repeat step 3 blocking only the unpdf wrapper, then with the DOCX and mammoth. Proves `load()` in `cv-reader.ts`.
5. **A-29, "Try again".** Block both the PDF.js script and the storage address (`localhost:9000`), reload, pick the PDF CV. The upload fails. Type a name on the name step if it can be reached; otherwise leave it. Unblock both and press "Try again". Expect the upload to finish, empty values to be filled with the notice showing, and a typed name to stay. Proves `onTryAgain` in `upload-control.tsx` and `tryAgain` in `use-cv-autofill.ts`.
6. **No "Try again" on a good upload.** In step 3, before Send, the file row has Remove only. Proves the `shown.status === 'failed'` condition on `onRetry`.
7. **The 5 seconds.** Do step 3 up to Send, but instead of unblocking, make the script hang (throttle to a very slow custom profile just before Send). The submit request should start about 5 seconds after the click, never later, and the status is `failed`. Measure it from the click to the submit request's start. Proves the single `timeout` in `cvTextForSubmit`.
8. **Broken file.** Pick `broken.pdf` and Send. If the server refuses the file itself, that is expected. No second read: put a breakpoint or log in `readCv` and see it hit once.
9. **Removed.** With PDF.js blocked, pick the CV, remove it, unblock, Send. No request for the script. Proves `picked.current = file` in `pick`.
10. Look at the submit request of steps 3 and 7: `cvText` has only `text` and `status`.

Repeat 3 and 5 in Safari and Firefox if available. Safari before 18.4 can never load PDF.js (it needs the global `Iterator`), so there the status stays `failed`.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All steps pass in Chrome. The scripts to block are 1.4 MB (PDF.js) and two small ones for a PDF, and 203 KB and 194 KB for a DOCX.

- Blocked at first, unblocked before Send: the script is asked for again, and the CV is stored as `readable` with its text. The same for the PDF's small script and the DOCX's.
- A script that hangs at Send: the submit started 4.9 seconds after the click, with status `failed` and no text.
- "Try again" after a failed upload: the upload finished, and name, email and phone were filled in.
- Two files at once: the message shows, and the company received the first file.
- A removed CV and a broken file cause no second read.

Safari and Firefox were not available, so they are not checked.
