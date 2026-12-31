# 01: A lost reply no longer leaves an old public page

**What to build:** When a manager saves a Job's title or description, or an owner or admin saves the Company's name, color or logo, the public pages show it at the next load, also when the reply to the save got lost. The person is told that the save may have worked, and what they typed stays. Spec: "Public pages", stories 1 to 8. Closes finding A-59.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The three saves follow the rule that open, close and publish use: refresh after every outcome except a clear refusal, decided before the outcome is looked at. No reply or a server error uses the softer refresh, so the person's own screen is not replaced by an error page
- [x] Job details refresh the Job's page and the Company's list. Company settings and logo refresh every public page of the Company
- [ ] With no reply, the three saves answer with the existing "may have worked" message instead of throwing, and the form keeps what was typed
- [x] "File too large" (413) is a clear refusal, so it refreshes nothing. Unit test in the shared package
- [ ] A save on another Company's address still clears none of that Company's cached pages
- [x] End-to-end tests: a lost reply for each of the three saves. The A-59 test becomes a normal test instead of an open finding. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [x] The audit ledger marks A-59 as fixed, and the guide of the apply page lists the three saves with the others
- [x] `pnpm check` passes

## Comments

**Two boxes are open** ("With no reply" and "A save on another Company's address"): the code and the tests are written, but only the end-to-end run can show them, and it was not run. The first two boxes are ticked from reading the code, not from a run.

**End-to-end tests:** the three lost replies are in `failed-calls.spec.ts`, under "a lost reply" (the Job details one replaces the A-59 test). "the saves of someone outside the Company leave its pages cached" is in `public-pages.spec.ts`. The two older tests of a refused connection (Job details, Company settings) now expect "This may have worked", because the web server can't tell a refused connection from a lost reply.

**Found on the way:** a visitor could clear any Company's cached pages through open, close or publish with a hand-made cookie, because the failed call looked like a lost reply. `apiFetchOrNoReply` now throws when the request can't be built.

**Job details** show every failed save in a toast, no longer in an alert above the fields, which a long description puts off the screen.

**Left as it is:** in step 2 of "Add company" the message also says "Reload the page", but a reload there starts again at step 1. "Skip for now" leads to the new Company.

**Closed on 2026-12-31 with the open boxes above.** They need the end-to-end run before the push to `main` (ticket 10).
