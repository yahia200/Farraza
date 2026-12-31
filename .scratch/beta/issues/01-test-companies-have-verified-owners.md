# 01: Test companies have verified owners

**What to build:** The end-to-end tests create every Company with an Owner whose email is verified, the way a real person would. Nothing changes in the app. Without this, ticket 03 would break most of the suite at once. Spec: "Testing Decisions", "Shared helpers".

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The shared helper that creates a Company verifies its Owner's email first, through the link in the test email and the API's own route, not by writing to the database
- [x] A User made without a Company stays unverified unless the test asks for it, so the tests about verifying an email still mean something
- [x] Every other place in the suite that creates a Company directly uses a verified User too, including the test that saves data for the next release run and the race between two Companies of the same name
- [x] The rate limits of sign-up and verification are not hit when many tests create Companies at once
- [x] No test outside this change needed another expectation
- [x] `pnpm check` passes. The end-to-end suite itself runs before the push to `main` (ticket 10)

## Comments

- **For later tickets:** `createCompany()` gives an Owner with a verified email. Its Members (`company.recruiter`) and a plain `createUser()` stay unverified. A User who has to create a Company on their own: `createUser('Salma Adel', { verified: true })` (`apps/e2e/support/data.ts`).
- **Limits:** the helper uses the link that sign-up already sent. It never asks for a second one, which allows 5 per 10 minutes. Each User has a visitor address of their own, so that is one sign-up and one verification per address.
- **Direct creators:** the race between two Companies of the same name and the lost reply while creating a Company now ask for a verified User. The main journey already confirmed the address on screen. The test that leaves data for the next release run uses `createCompany()`, so it needed no change of its own.
- **New test:** `tests/data.spec.ts` checks who is verified and who isn't, so a change of the helper can't quietly verify everyone.
- **Not run:** the end-to-end suite. That no other test needs another expectation comes from reading them: the only thing that changes for a verified Owner is that the dashboard's email reminder is gone, and no test expects it for a Company made by the helper. Ticket 10 confirms it.
