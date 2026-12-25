# 03: Dashboard actions say when a call failed

**What to build:** Changing a Member's role, removing a Member, signing out, saving Job details, creating a Job, adding a Member and the add-company wizard say so when the call itself fails. The page stays, and so does what the person typed. For creating a Job or a company the message is: "This may have worked. Reload the page and check before you try again." Findings A-27 (dashboard, without the form builder) and A-38. Spec stories 13, 14, 17, 18, 19.

Use each screen's existing toast or form message, following the Job status buttons. Framework signals are rethrown **first**, because sign-out and creating a company succeed through a redirect. The form builder is ticket 04.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Every action above shows a message when the call fails, and the page is not replaced
- [ ] What the person typed is still there, and the form can be sent again
- [ ] A failed Job or company creation shows the A-38 message word for word
- [ ] A session that has ended leads to sign-in, not to a connection error
- [ ] Sign-out and creating a company still redirect without flashing an error
- [ ] Browser check of every action with the API stopped, then with the browser offline. Each message is actually seen, not hidden behind an open dialog or sheet; results recorded below
