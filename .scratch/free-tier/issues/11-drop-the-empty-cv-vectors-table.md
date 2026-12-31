# 11: Drop the empty CV vectors table

**What to do:** Remove the unused table from the schema and from production. It frees almost nothing, so it can wait. It can't be undone, and after it the API can't go back to a version from before ticket 05. Spec: "Release, in two steps", step 2.

**Blocked by:** 10

**Status:** ready-for-human

- [ ] The new API has run in production long enough that going back to the version before is no longer needed. Yahia decides when
- [ ] The table is still empty in production
- [ ] The table is out of the contract. Contract emitted, the snapshot and ref files committed as past schema commits did. The database schema docs, the audit's test data and the one-off scripts of tickets 04 and 05 no longer need it
- [ ] `pnpm check` passes
- [ ] `pnpm e2e --release` is expected to stop at this change, because it never agrees to losing data. Decide by hand how to go on (`docs/branching.md`), and write the decision here
- [ ] Preview the change of production's database. Expect only this table to go
- [ ] Apply it with an explicit yes, then check it with `prisma db verify`
