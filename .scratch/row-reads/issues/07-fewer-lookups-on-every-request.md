# 07: Fewer lookups on every request

**What to build:** Every signed-in request finds the session with its user, and the company with the caller's membership, in one query each. The membership the guard loaded is reused instead of being read again by the overview and by mark-seen. See report Minor.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] 4 queries become 2 on a guarded request, verified in captured SQL
- [ ] Missing company and non-member still answer the same way they do today
- [ ] Session expiry, MFA state and activity touching behave as before
- [ ] The overview's "all seen before" date is still read correctly after "Mark all as seen"
