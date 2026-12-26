# 02: The main journey, from sign-up to Hired

**What to build:** One browser test follows a Company from nothing to a hired Candidate. It is tagged `@smoke` and is the first test to look at when anything breaks. Story 7.

1. Sign up, open the link in the verification email, create a Company.
2. Create a Job, add a required question, ask for a CV, publish the form, open the Job.
3. In a second browser context, with no session: open the public page, apply with an invented CV.
4. Back as the owner: the Application is under New applications and on the board in the first Stage.
5. Open the Candidate: the answer and the CV's name are there, and the CV downloads.
6. Move the Candidate to Hired from the menu (dragging is in ticket 10). After a reload they are still in Hired, and the activity shows the Move.

Built with it, because later tickets need them: the invented CVs (one PDF, one DOCX, each well over the 100 characters that make a CV readable), the Mailpit reader, and the browser fixture that gives each test its own visitor address (valid IPv4) and answers the invented logo address with the image from the E2E public bucket (spec, "Setup").

**Blocked by:** 01

**Status:** ready-for-agent

- [x] The test passes 10 times in a row (`--repeat-each=10`), with several workers
- [x] The visitor address reaches the API: with the header removed, repeated sign-ups get "Too many attempts"; with it, they don't
- [x] The upload to storage still works with the extra header on every request of the context
- [x] A logo uploaded to a Company shows on its public page in this setup
- [x] Seen failing for the right reason: record what was broken
- [x] Controls are found by role and name. Any accessible name added to the product is listed below

## Comments

Done on 26 December 2026. The journey is `apps/e2e/tests/main-journey.spec.ts` (`@smoke`). What the browser fixture promises is checked in `tests/browser.spec.ts` (`@setup`).

**Time:** the journey takes 10 to 15 seconds. The three tests, 10 times each with 4 workers: 30 passed in about a minute.

**What was broken to see each test fail** (each restored afterwards)

| Broken | Seen |
|---|---|
| A Move doesn't write the new Stage (`pipeline.repository.ts`) | After the reload the Stage is "Applied", not "Hired" |
| The New applications of the overview are empty (`overview.service.ts`) | The Candidate isn't on the overview |
| A submit stores no answers (`applications.repository.ts`) | The answer isn't in the Candidate's sheet |
| The download link names the file "file" (`storage.service.ts`) | "file" instead of "nadia-fahmy.pdf" |
| No visitor address in the browser's headers (`support/visitor.ts`) | "Too many attempts. Wait a minute and try again." within the first five sign-ups |
| The logo address isn't answered (`support/browser.ts`) | No logo on the public page |

The steps for sign-up, email verification, the form, publishing and the public page were not broken one by one.

**Extra header and storage:** the CV's `PUT` to RustFS carried `x-forwarded-for` and got 200 (logged once in a temporary edit).

**CVs:** both were read in the browser by the apply page, which filled in name, email and phone (temporary copy of the journey; ticket 07 keeps that check). They are made by `support/cvs/make-cvs.ts`.

**Accessible names added to the product:** none. Two things have no name to find them by: the logo's file input, reached through the "Upload image" button, and the logo itself (`alt=""`), found by its address.

**Not solved:** two of about 15 runs stopped before any test with "Mailpit doesn't answer on http://localhost:8025" after 30 seconds. Both came seconds after another run had stopped Mailpit. In the one that could be looked up, the container was running. 14 quick restarts of a separate Mailpit container didn't show it. The next run worked each time.
