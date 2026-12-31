# 10: Release the vector change and clean up production

**What to do:** Bring tickets 04 to 06 to production in the right order, and then free the space. Every step is the **owner's**, to approve and do one by one. Emptying the table can't be undone. Spec: "Release, in two steps".

The exact commands, and how the last release did it, are under "Release" in the last ticket of the Match rank spec (`.scratch/match-rank/issues/05-end-to-end-test-and-docs.md`).

**Blocked by:** 04, 05, 06

**Status:** ready-for-human

- [ ] Before the merge: `pnpm e2e --release` on `staging`, then `pnpm e2e --status`
- [ ] Preview the change of production's database. Expect only the new column on the match scores. Stop if it lists anything else or asks about losing data
- [ ] Apply it, and check it with `prisma db verify`. The live API keeps working
- [ ] Merge `staging` into `main`, and wait until the new API version serves all traffic. An older one still writes CV vectors
- [ ] Run the script of ticket 04 (copy the chunker version). A second run must change 0 rows
- [ ] Check that no scored row that has CV vectors is without the number
- [ ] Run the script of ticket 05 (empty the CV vectors table). It refuses if the check before would fail
- [ ] Run the script of ticket 06 (delete the vectors of old Requirements versions)
- [ ] Look at the database size in Neon before and after, and write both here
- [ ] In production: submit a test Application with a CV, change the Requirements and run a Re-check. Both end with a rank, and the CV vectors table stays empty

**Rollback.** Until ticket 11 the API can go back to the version before. That version finds no CV vectors, makes them again and stores them. After the next release, run the scripts of tickets 04 and 05 again.
