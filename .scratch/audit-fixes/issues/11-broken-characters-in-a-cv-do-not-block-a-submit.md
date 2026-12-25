# 11: Broken characters in a CV don't block a submit

**What to build:** An Applicant whose CV text contains half an emoji can send their Application. Cleaning CV text replaces each lone half of a surrogate pair with the replacement character; whole emoji are kept. Finding A-44. Spec story 29.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Shared tests: a lone first half, a lone second half, a whole emoji, and a cut at the length limit
- [ ] A local submit whose CV text has a lone half, in a value the form asks about, is accepted by Postgres; result recorded below
