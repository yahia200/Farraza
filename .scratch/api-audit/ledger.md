# API audit ledger

Every finding of the API audits and what was decided. `/api-audit` reads this before it looks at code and updates it after.

- **open**: confirmed, waiting for the owner. **accepted**: to be built. **fixed**: gone, with the commit.
- **declined**: real, but the owner chose not to. **rejected**: not true, or not worth anything.
- A declined or rejected finding comes back only when its "Reopen when" is true.

The entries up to A-19 come from the two passes before the skill existed: [row reads](../row-reads/report.md) (24 December 2026) and [limits](../limits-audit/report.md) (25 December 2026). What those passes built is in their `issues/` folders and is not repeated here. A "Reopen when" marked * was written with the skill, not said by the owner.

## Open

| Id | Finding | Where | Evidence | Source |
|---|---|---|---|---|
| A-01 | A Re-check, or scoring after a submit, may stall while nobody is on the page: Cloud Run gives no CPU between requests | `recheck/recheck.service.ts`, `embedding-match/match-scoring.processor.ts` | Unproven: needs a test on the deployed app (`docs/feature-backlog.md`, "Re-check may stall") | limits, A |
| A-02 | Each Re-check chunk reads and sorts all of the Job's Applications to take 50. An index on `applications (job_id, id)` would likely fix it | `recheck/recheck.repository.ts` | Measured (312 rows a chunk); the index was not tried | row reads, follow-up 1 |
| A-03 | The board's missed-must-have and match-score reads each go through a `company_id` index, so they grow with the company, not the Job | `pipeline/pipeline.repository.ts` | Measured (about 21,000 index entries a board read) | row reads, follow-up 2 |
| A-05 | Uploads that are never submitted stay in the bucket and in `files` | `storage/`, `docs/db-schema.md` §9 | Traced | both passes |
| A-06 | The web app no longer calls `GET .../recheck` (the count); remove it or keep it | `recheck/recheck.controller.ts` | Traced (limits ticket 09) | limits, handoff |
| A-20 | "Mark all as seen" also marks Applications that arrived after the page was loaded, and nothing tells the Member | `overview/overview.service.ts` (`markAllSeen`), the overview and "Show all" pages | Measured by replaying the steps in SQL. Built as specified (`.scratch/dashboard-overview/spec.md`), so it is the owner's call. Fix: send back the time the list was read, taken before the queries, and store `GREATEST(stored, LEAST(now, sent))` | trial of this skill, `overview` unit |
| A-21 | One failed read replaces the whole dashboard, sidebar included, with Next.js's own error page: `apps/web/app` has no `error.tsx` | `apps/web/lib/dal.ts` (every read that throws), `apps/web/app/(dashboard)/layout.tsx` | Reproduced in a small copy of the page structure, not in the real app. `(dashboard)/error.tsx` alone is not enough when the whole API is down, because the layout reads the API too | trial of this skill, `overview` unit |

## Fixed

| Id | Finding | Fixed by |
|---|---|---|
| A-04 | An interviewer's "Waiting for your rating" read about 7,500 index entries in each of two queries | Limits ticket 08: 237 in each on the audit database (25 December 2026) |

## Declined

| Id | Finding | Reason | Reopen when |
|---|---|---|---|
| A-07 | Make the idle queue poll less (`drainDelay`) | The API scales to zero, so an idle instance does not poll | The API keeps CPU always allocated |
| A-08 | Store rating and match summaries on `applications` | Dropped for now: every rating would lock and rewrite the Application row | * Sorting or filtering the board on the server is planned |
| A-09 | Poll a running Re-check less often than every 1.5 s | The polls may be what keeps the run going (A-01) | A-01 is settled |
| A-10 | Exact New applications totals above 99 | The owner accepted "99+" | * The owner asks for exact totals |

## Rejected

| Id | Finding | Reason | Reopen when |
|---|---|---|---|
| A-11 | Page the board | At 312 Applications per Job, a page of 50 plus stage counts read more rows than the unpaged query | * Jobs reach the thousands |
| A-12 | Keep a counter of Applications on the Job | Every submit would lock the Job row | - |
| A-13 | Raise BullMQ's `stalledInterval` | A killed job was still not recovered after 200 s | - |
| A-14 | Lower the 100,000 cap on pending email tokens and OIDC states | A flood would push out real users' links sooner | - |
| A-15 | Page the members list | Companies have 1 to 5 Members | * Companies with dozens of Members |
| A-16 | Shorten session lifetimes, or merge more of the session and membership lookups | Already one statement each | - |
| A-17 | Clean up expired sessions and tokens on a schedule | Each write already deletes the expired ones | - |
| A-18 | Trim the Job list response | Whole rows, but only for a few Jobs | * Companies with dozens of Jobs |
| A-19 | Shorten the public pages' one-hour cache | Every edit in the app already expires it | - |
