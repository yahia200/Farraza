# 06: Saving Requirements removes the old versions' vectors

**What to build:** When a manager saves changed Requirements, the vectors of all older versions of that Job are deleted. An Application that arrives at the same moment is still accepted, and the next Re-check brings it up to date. Spec: "Match scores without stored vectors", stories 23, 24 and 26.

**Blocked by:** None (can start immediately). It changes the same scoring code as 05, so build the two one after the other

**Status:** ready-for-agent

- [ ] Saving a new Requirements version deletes the Job's older vectors in the same transaction, also when the new list is empty
- [ ] A refused save (a conflict with another save, or the Edit limit) deletes nothing
- [ ] The old Requirements themselves and all saved scores stay
- [ ] A scoring that is still working with the older version ends normally when its stored vectors are gone, using the ones it has in memory. The error "No vector for a Requirement" can't come from this any more
- [ ] Such a scoring leaves no vectors of the older version behind. The very small window that the spec accepts is described in a comment in the code
- [ ] Its score never replaces one of the newer version, and Re-check picks the Application up
- [ ] Service specs for the points above, with a save that lands in the middle of a scoring
- [ ] End-to-end test: a Requirements save removes the older vectors, and a submit at the same moment is accepted. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [ ] A one-off SQL script deletes the vectors of old versions that exist already. It is checked on a scratch database (never `hiring`), and a second run deletes 0. The numbers are in this ticket's comments
- [ ] The database schema docs and the scoring guide are updated
- [ ] `pnpm check` passes
