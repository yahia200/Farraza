# 06: Saving Requirements removes the old versions' vectors

**What to build:** When a manager saves changed Requirements, the vectors of all older versions of that Job are deleted. An Application that arrives at the same moment is still accepted, and the next Re-check brings it up to date. Spec: "Match scores without stored vectors", stories 23, 24 and 26.

**Blocked by:** None (can start immediately). It changes the same scoring code as 05, so build the two one after the other

**Status:** ready-for-agent

- [x] Saving a new Requirements version deletes the Job's older vectors in the same transaction, also when the new list is empty
- [x] A refused save (a conflict with another save, or the Edit limit) deletes nothing
- [x] The old Requirements themselves and all saved scores stay
- [x] A scoring that is still working with the older version ends normally when its stored vectors are gone, using the ones it has in memory. The error "No vector for a Requirement" can't come from this any more
- [x] Such a scoring leaves no vectors of the older version behind. The very small window that the spec accepts is described in a comment in the code
- [x] Its score never replaces one of the newer version, and Re-check picks the Application up
- [x] Service specs for the points above, with a save that lands in the middle of a scoring
- [x] End-to-end test: a Requirements save removes the older vectors, and a submit at the same moment is accepted. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [x] A one-off SQL script deletes the vectors of old versions that exist already. It is checked on a scratch database (never `hiring`), and a second run deletes 0. The numbers are in this ticket's comments
- [x] The database schema docs and the scoring guide are updated
- [x] `pnpm check` passes

## Comments

**The script** is `apps/api/scripts/delete-old-requirement-vectors.sql`. Checked on scratch database `freetier_05` (dropped) with the audit's data and three more Jobs with 4 vectors for each version: one with vectors for versions 1 to 3, one whose version 2 is an empty list, and one with only version 1.

- First run: `DELETE 12`, the 8 old ones of the first Job and the 4 of the second. The current ones of the other Jobs stayed. Second run: `DELETE 0`.
- All Requirements versions and all scores were the same afterwards (compared by hash).

**The real queries** ran on the same database, with the built API code and an invented embedder:

- A save landed at six points of a scoring: before it reads the vectors, while it embeds the Requirements, before it stores them, between storing and reading them back, after that, and while it embeds the CV. Each time it ended `scored` for the older version with no old vectors left, Re-check's query found the Application, and the next scoring used the new version.
- A save whose number was taken failed and deleted nothing. An empty list deleted the vectors, and the versions and scores stayed.
- 150 rounds of two scorings beside a save: all scored, no error, old vectors left in 0.
- A whole scoring held inside the accepted window (after the save's delete, before its commit) left its vectors behind, as the spec expects. The next save removed them.

**The end-to-end tests** are in `background-work.spec.ts` ("a change of the Requirements removes the stored vectors of the older version") and `races.spec.ts` ("a submit during a change of the Requirements is accepted, …"). No route shows the vectors, so the first one reads them from the database through a new helper, `support/stored-vectors.ts`. That is an exception to the rule that no test reads the database, and `writing-tests.md` names it. The race test doesn't look at the vectors, because of the accepted window. Never run, so nobody has seen them pass or fail. When they first run, prove that they can fail (`writing-tests.md`): take the delete out of `createRequirementVersion`.
