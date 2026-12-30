# 07: Applying works, and refusals are clear

**What to build:** Browser tests of the public apply page. Story 12.

- **Every question type** answered once and shown correctly to the recruiter, a Repeating group and an Attachment included.
- **Required and limited answers:** Send with one missing takes the Applicant to it with a message.
- **CV autofill:** a PDF and a DOCX fill name, email and phone. An answer the Applicant already typed isn't replaced.
- **Files:** wrong type, too large, renamed to `.pdf`, two dropped at once (the first file stays), removed, replaced.
- **An upload that fails** offers "Try again" and then works. Playwright can fail that one request itself (https://playwright.dev/docs/mock).
- **Applying twice** says "You've already applied for this job."
- **Screening rules:** one that rejects and one that flags. The Applicant sees the normal "sent" page both times; the recruiter sees the reason.
- **A closed Job** and an unknown address show the not-found page.
- **At 375 px wide**, one full submit.

**Blocked by:** 02, 03

**Status:** resolved

- [x] Every point above
- [x] The submit limit is seen once: the sixth try from one visitor shows the "Too many attempts" message
- [x] Only invented CVs are used, and nothing under `test/cvs/` is read
- [x] Passes with `--repeat-each=5`
- [x] Seen failing for the right reason: record what was broken

## Comments

**Built on 26 December 2026.** `apps/e2e/tests/apply-page.spec.ts` (tag `@apply`, 18 tests), all in the browser. No product code changed.

**"Every point above" is unticked because of one app bug.** An Applicant skips an optional question, and the Company publishes the form again with that question required before they press Send. Send takes them back to the question, but **no message shows**: the page looks as if Send did nothing. Seen in the browser (`getByRole('alert')` in that step: not found after 5 s). The cause, from reading the code only: the API's error reaches the form, but the questionnaire hides it: a step that was skipped and isn't required never counts as invalid (`apps/web/node_modules/@shadcn/react/dist/questionnaire/index.js`: `skipped && !required` turns `invalid` off). `QuestionnaireItem` gets `required` from the form as it was when the page opened. The same Send shows its message when the question was answered instead of skipped ("whose answer is now too long"), which points at the skip. The test "that was skipped and is now required" checks the way back and the second Send only. Once this is fixed, add to it, after `send(page)`: `await expect(step(page, 'City (optional)').getByRole('alert')).toHaveText('This question needs an answer.');`

**How an earlier answer can be missing at Send.** Next refuses a missing required answer on its own step, so Send can only meet one on the last step, or when the form was published again while the page was open. Both are tested. A file the API refuses at Send (renamed to `.pdf`) goes back the same way, with its message.

**Real names and values:** "Try again" is the icon button "Try uploading {file} again". A CV may be 5 MB. The CV's file box is hidden while a CV is there, so "the first file stays" is tested on an Attachment. Replacing is tested on both.

**A duplicate is found by phone number too,** not only by email: two invented Applicants with one number gave "You've already applied for this job." The tests take their contact details from `submission()`, which gives each a new number.

**What was broken to see each test fail** (each restored afterwards)

| Broken | Seen |
|---|---|
| `formatAnswerText` treats 0 as no answer | Every question type: "Years of experience No answer" |
| `checkEntries` keeps the first Entry only | Every question type: the second Entry is missing |
| The maximum of a number isn't checked; Next doesn't check the step | Missing or wrong answer: "Enter a number of at most 40." is missing, each time |
| A server error doesn't open its step | Both tests of the form published again, and the renamed file: still on the last step |
| A server error's message is dropped | Answer now too long: the step opens without a message |
| Autofill leaves the phone out | PDF and DOCX: the phone is empty |
| Autofill writes over filled values | Typed answer: "Nadia Fahmy" instead of "Nadia F. Fahmy" |
| `checkCvFile` accepts any type; accepts up to 10 MB | Wrong type; too large: the message is missing |
| The API accepts any bytes as a PDF | Renamed file: no refusal |
| A drop of two takes the first | Two files: "Add one file at a time." is missing |
| Remove doesn't tell autofill | Removed CV: the name is still "Nadia Fahmy" |
| The first file's id stays in the answer | Replaced file: the recruiter has no "second.pdf" |
| No retry on a failed upload | Failed upload: no "Try uploading ... again" button |
| A duplicate is answered as a success | Applying twice: "You've already applied for this job." is missing |
| A reject rule never fires; a flag rule never fires | Screening rules: the recruiter sees no reason |
| The API answers 409 to a rejected Applicant | Screening rules: no "Application sent" |
| `findOpenJob` finds closed Jobs; an unknown Job gives an empty page | Not-found page: its text is missing |
| The long text box is at least 500 px wide | 375 px: the text box sticks out |
| Submit allows 50 tries | Sixth try: no "Too many attempts" |

**Time:** the 18 tests take 21 s; 5 times each, 90 passed in 1.3 min.

**Not covered here:** Attachments other than a document (image, video and audio have their own checks in the browser), a DOCX or an image renamed to something else, and dropping two files on the CV step.

**The app bug is fixed on 2026-12-26**, on the owner's word ("fix 07"). When the API refuses a step that was sent without an answer, the page now treats that step as required (`nowRequired` in `apps/web/components/apply/apply-form.tsx`). The message then shows, "(optional)" and Skip go away, and Next checks the answer. An optional answer that is refused for another reason can still be skipped. The CV step had the same bug and has its own test. Both tests were seen failing first. A-31 in the ledger (a new form can hold questions that this page never had) is a different problem and still open.
