# 15: Sign-up doesn't wait on a silent mail server

**What to build:** Sign-up finishes within about 10 seconds when the mail server is silent, down from about 90. The new User can carry on and ask for a new link from the dashboard reminder. Finding A-34. Spec story 34.

Mail gets about 3 seconds each to connect, be greeted and per command, 10 seconds for the message, and 10 seconds in total per send. The total also applies to password reset emails. A send that runs out is logged as today. This does not settle A-33 (when the reset email is sent), which waits for the owner.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] API service tests: the verification and the reset email are both sent with a time limit, and sign-up succeeds when the send fails
- [ ] Local check: with mail pointed at a server that accepts connections and never answers, a sign-up finishes in about 10 seconds; the measured time is recorded below
- [ ] The failed send is logged, and the dashboard reminder can send a new link once mail works
- [ ] A normal send still works
