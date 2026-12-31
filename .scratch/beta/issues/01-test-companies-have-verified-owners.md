# 01: Test companies have verified owners

**What to build:** The end-to-end tests create every Company with an Owner whose email is verified, the way a real person would. Nothing changes in the app. Without this, ticket 03 would break most of the suite at once. Spec: "Testing Decisions", "Shared helpers".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The shared helper that creates a Company verifies its Owner's email first, through the link in the test email and the API's own route, not by writing to the database
- [ ] A User made without a Company stays unverified unless the test asks for it, so the tests about verifying an email still mean something
- [ ] Every other place in the suite that creates a Company directly uses a verified User too, including the test that saves data for the next release run and the race between two Companies of the same name
- [ ] The rate limits of sign-up and verification are not hit when many tests create Companies at once
- [ ] No test outside this change needed another expectation
- [ ] `pnpm check` passes. The end-to-end suite itself runs before the push to `main` (ticket 10)
