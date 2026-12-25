# 08: Fewer reads on the company overview

**What to build:** The overview shows the same lists and totals from fewer database reads: a total is asked for only when its list is full, whether any Job exists only when none is open, and open Jobs are read once. Spec story 27.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] What the overview shows is unchanged for every role
- [x] No count is read for a list that is not full; a full list still shows its real total
- [x] Open Jobs are read once
- [x] Overview tests cover empty, part-full and full lists

## Comments

Done. Response shape and the web app are unchanged.

Decisions the spec did not settle:

- **Full list means `items.length` equals its limit.** One helper, `withTotal` in `overview.service.ts`, reads the rows, then counts only for a full list. The cost: a full list now reads rows and count one after the other, not in parallel.
- **"Open Jobs are read once" includes the interview Stage lookup.** `findInterviewStageIds` read the open Jobs again (with their Stages). It now takes the open Job ids already read and queries `stages` by `companyId`, `publicLabel` and `jobId.in(...)`, and reads nothing with no open Job. The alternative, including Stages in `findOpenJobs`, would have read Stages for roles that never use them.
- **The open Job id stays server-side.** `findOpenJobs` returns `OpenJob` (`OpenJobActivity` plus `id`); the service drops the id from `recentJobs`.
- **"Show all" is unchanged:** it still uses `findOpenJobIds`, which reads ids only.

References: query builder `where` with `.in()` and `.select()`, `.claude/skills/prisma-8/` (queries-postgres.md), used as in the existing `findAutoRejections`.

Not measured: the saving in reads is taken from the code and the specs, not from a run against a database. The new `stages` query is covered by `overview.repository.spec.ts` (recorded SQL), not run against Postgres.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- An owner's overview showed 5 New applications with the real total of 12.
