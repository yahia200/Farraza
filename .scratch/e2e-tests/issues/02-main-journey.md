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

- [ ] The test passes 10 times in a row (`--repeat-each=10`), with several workers
- [ ] The visitor address reaches the API: with the header removed, repeated sign-ups get "Too many attempts"; with it, they don't
- [ ] The upload to storage still works with the extra header on every request of the context
- [ ] A logo uploaded to a Company shows on its public page in this setup
- [ ] Seen failing for the right reason: record what was broken
- [ ] Controls are found by role and name. Any accessible name added to the product is listed below

## Comments
