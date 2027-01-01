# 03: One Company per account, with a verified email

**What to build:** A User can own one Company, and only after verifying their email. The app says why before anyone fills in a form. Being a Member of other Companies stays unlimited, and nobody loses a Company they already have. Spec: "Creating a Company", stories 1 to 4 and 7 to 12.

**Blocked by:** 01 (otherwise most end-to-end tests can't create a Company)

**Status:** resolved

- [x] The API refuses a second Company with a 409, and an unverified email with a 403, in that order. Each has its own code, shared by both apps
- [x] Two requests of one User at the same moment create exactly one Company: the check and the insert run in one transaction that locks the User's row first, with the lock that doesn't block foreign-key checks
- [x] A User who already owns several Companies keeps them all and can't add another
- [x] Being added to a Company as a Member checks none of this
- [x] A signed-in read says whether the caller may create a Company and why not. Only the two screens that create one call it
- [x] "Add company" in the company switcher is disabled for an Owner, with the reason in a tooltip, using the existing pattern for disabled buttons. It costs no extra request. A Member who owns no Company can use it
- [x] An unverified User sees "Verify your email first" with the button that sends the link again, on both screens. After opening the link they can go on
- [x] An Owner who opens the "Add company" page by its address sees that each account can own one company during the beta, and a way back
- [x] "I'm joining my team" on the onboarding page works for everyone
- [x] Service specs: both refusals and their order, an Owner of several, a Member who owns none. A repository spec shows the lock before the insert
- [x] End-to-end tests written: refused before and allowed after verifying, a second Company refused, an Owner added elsewhere, a Member creating their own, and the race. New routes are in the lists for roles, separation and valid bodies
- [x] The guides for companies and auth say what is checked, and nothing still says that a verified email gates nothing
- [x] `pnpm check` passes

## Comments

- **The read:** `GET /api/company-creation` answers `{ refusal }`, null when the caller may create a Company. It isn't under `companies/`, because "creation" could be a Company's slug. Ticket 04 can add its read below it, and ticket 06 a second field beside `refusal`.
- **A new reason** ("the beta is full"): a line in `COMPANY_CREATION_REFUSALS` (`packages/shared/src/company-creation.ts`), a check at the end of `CompaniesService.creation`, and a `case` in `CompanyCreationRefused` (`apps/web`). The compiler asks for the last one. `create` asks `creation` first, so it refuses by itself, with a 409 unless told otherwise.
- **The refusal's code** is `errorCode` in the body, as for the Google sign-in refusal. The text comes from the same record, so the API and the tooltip say the same.
- **Trap for ticket 04, which changes the same step:** creating a Company makes the User an Owner, and the action draws `/companies/new` again before step 2 (logo and color) shows. `AddCompanyWizard` ignores the refusal while it creates and after. Keep that when the two screens share a step.
- **Chosen here:** if the API still refuses at the end (another tab, or a lost reply and a second press), the page is drawn again and shows the reason; onboarding then leads to the Company. The email reminder at the top of the dashboard hides on "Add company", which says the same.
- **No constant for the number 1:** the spec puts "One Company per Owner" beside the Edit limit. The rule is a yes or no (`ownsCompany`), and a number that can't be changed to 2 would mislead.
- **Checked on a real Postgres (scratch database, 100 races of two requests by one User):** always one Company and one 409. The same code without the lock gave two Companies in all 100. Adding a User as a Member goes through while the lock is held, and waits with `forUpdate`.
- **No entry needed in the lists for roles, separation and valid bodies:** the only new route is a signed-in GET outside a Company, which those tests find by themselves.
- **Not run:** the end-to-end suite (ticket 10), and nothing was looked at in a browser. Look first at "Add company" as a Member with a verified email: step 2 has to stay after step 1.
