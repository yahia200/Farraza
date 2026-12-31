# 06: Join the waiting list

**What to build:** A User who finds the Beta full joins the Waiting list with one click, and sees that they are on it whenever they come back. Spec: "Waiting list", stories 14, 16 and 19.

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] A new table holds the User, when they joined, when they were let in and when that email was sent. A User is on it at most once, and the row goes when the User is deleted. The change only adds, and the database docs describe it
- [ ] Joining needs a session and a verified email. It is refused for an Owner and while the Beta still has places
- [ ] Joining twice, also at the same moment, answers the same as once and keeps the first date
- [ ] The read of ticket 03 also says whether the caller is on the list
- [ ] The full screen shows "Join the waiting list". Afterwards, and at every later visit, it shows "You're on the waiting list. We'll email you when it's your turn."
- [ ] After a lost reply, trying again does no harm and ends in the same screen
- [ ] A User on the list can still be added to a Company as a Member
- [ ] Service specs: who may join, and joining twice
- [ ] End-to-end tests on the second API written: joining, joining twice at once, refused when unverified. The new route is in the lists for roles, separation and valid bodies
- [ ] Every row of the spec's table of situations, except "Let in", was checked by hand at phone and desktop width
- [ ] `pnpm check` passes
