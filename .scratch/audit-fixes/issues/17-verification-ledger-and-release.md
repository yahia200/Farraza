# 17: Verification, ledger and release

**What to build:** All 19 fixes are checked together, the audit ledger says what was fixed and where, and the release goes out with the API live before the web app.

**Blocked by:** 01 to 16

**Status:** ready-for-agent (steps marked **Owner** need the owner)

Combined branch:

- [x] Build, lint, type checks, API tests and shared tests pass
- [x] Every ticket has its browser or local results recorded; missing ones are done here
- [x] Checks that cross tickets, with the API stopped: a failed action (02, 03, 04) followed by "Try again" on a failed page (01); and a publish with a lost reply (06) shows its message in the form builder (04)
- [x] The web rules, API rules, database doc, ADR-0006 and ADR-0007 match what was built

Vercel preview (its cache was not part of the audit):

- [ ] **Owner:** approve pushing a branch for the preview, by name
- [ ] The preview's API is known before testing. No staging API exists, so check which one it calls and create no test data in production without the owner's yes
- [ ] The A-47 check from ticket 06 repeated on the preview: two companies' public pages stay cached after a sign-in elsewhere

Ledger:

- [x] Each of the 19 findings moves to Fixed with its commit

Release. A push to `main` deploys both apps (`docs/branching.md`), but A-23 and A-48 need the API live first. Vercel can hold a production build until it is promoted by hand, and promoting it does not rebuild it: https://vercel.com/docs/deployments/promoting-a-deployment#staging-and-promoting-a-production-deployment

- [ ] **Owner:** before the merge, turn off "Auto-assign Custom Production Domains" (Vercel project, Settings, Environments, Production, Branch Tracking)
- [ ] **Owner:** merge `staging` into `main` and wait until the new Cloud Run revision serves traffic
- [ ] **Owner:** promote the waiting web build, then turn the setting back on if wanted
- [ ] After the release: a Move and opening a Candidate work in production
- [ ] A rollback goes the other way: the web app first, then the API

## Comments

**26 December 2026.** The combined branch is checked and the ledger is updated. Build, lint, type checks, 924 shared tests and 938 API tests pass on `6a57482`; only files under `.scratch/` changed after it. The browser checks used: production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

Cross-ticket checks, all pass: a failed Job save, a failed draft save and a failed sign-in, each followed by a page that could not load and "Try again"; and a publish with a lost reply, which shows its message in the form builder (ticket 06, step 3).

Open: everything marked **Owner**, the Vercel preview, and the check after the release. Not checked anywhere: Safari, Firefox, Google sign-in, a real mail provider and a real embedder.
