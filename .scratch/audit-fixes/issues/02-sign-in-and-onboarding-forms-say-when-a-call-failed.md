# 02: Sign-in and onboarding forms say when a call failed

**What to build:** Sign-in, sign-up, forgot password, reset password, and onboarding's "Check again" and "Create company" show a message in the form when the call itself fails, and keep what the person typed. For creating a company the message is: "This may have worked. Reload the page and check before you try again." Findings A-27 (these pages) and A-38 (company). Spec stories 15, 16, 17, 19.

These pages have no toasts, so the message goes in the form. Several of these actions succeed through a redirect, which arrives as a thrown error: framework signals must be rethrown **first** in every `catch`.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Each of the six actions shows a message in the form when the call fails, and the form can be sent again
- [ ] What the person typed is still there
- [ ] "Check again" keeps the page when it fails
- [ ] A failed company creation shows the A-38 message word for word
- [ ] A session that has ended leads to sign-in, not to a connection error
- [ ] Sign-in, sign-up and creating a company still redirect without flashing an error
- [ ] Browser check of every action with the API stopped, then with the browser offline; results recorded below
