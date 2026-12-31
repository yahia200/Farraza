# 03: One Company per account, with a verified email

**What to build:** A User can own one Company, and only after verifying their email. The app says why before anyone fills in a form. Being a Member of other Companies stays unlimited, and nobody loses a Company they already have. Spec: "Creating a Company", stories 1 to 4 and 7 to 12.

**Blocked by:** 01 (otherwise most end-to-end tests can't create a Company)

**Status:** ready-for-agent

- [ ] The API refuses a second Company with a 409, and an unverified email with a 403, in that order. Each has its own code, shared by both apps
- [ ] Two requests of one User at the same moment create exactly one Company: the check and the insert run in one transaction that locks the User's row first, with the lock that doesn't block foreign-key checks
- [ ] A User who already owns several Companies keeps them all and can't add another
- [ ] Being added to a Company as a Member checks none of this
- [ ] A signed-in read says whether the caller may create a Company and why not. Only the two screens that create one call it
- [ ] "Add company" in the company switcher is disabled for an Owner, with the reason in a tooltip, using the existing pattern for disabled buttons. It costs no extra request. A Member who owns no Company can use it
- [ ] An unverified User sees "Verify your email first" with the button that sends the link again, on both screens. After opening the link they can go on
- [ ] An Owner who opens the "Add company" page by its address sees that each account can own one company during the beta, and a way back
- [ ] "I'm joining my team" on the onboarding page works for everyone
- [ ] Service specs: both refusals and their order, an Owner of several, a Member who owns none. A repository spec shows the lock before the insert
- [ ] End-to-end tests written: refused before and allowed after verifying, a second Company refused, an Owner added elsewhere, a Member creating their own, and the race. New routes are in the lists for roles, separation and valid bodies
- [ ] The guides for companies and auth say what is checked, and nothing still says that a verified email gates nothing
- [ ] `pnpm check` passes
