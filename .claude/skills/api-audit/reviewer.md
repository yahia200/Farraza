# Reviewer brief

You review one unit of the codebase as it stands: one user flow, from the page down to the SQL. Write your report to `<run folder>/units/<unit>.md` and change nothing else.

## Before you read code

- `node .claude/skills/api-audit/scripts/units.mjs <unit>` lists your files. All of them are yours.
- `.claude/skills/api-audit/bar.md` says what the owner wants to hear about.
- `.scratch/api-audit/ledger.md` says what is already known, decided or ruled out. Do not raise those again. If a "Reopen when" has come true, say so.
- `.claude/rules/api.md` and `.claude/rules/web.md` say how the app is meant to work, and why some odd-looking code is deliberate.
- `<run folder>/baseline.json` has every statement each GET route sent, with rows, buffers and parameters. Read your routes' entries.

## How to review

Follow the flow, not the file list. For each page, server action, route and background job in your unit, trace what one use of it does: requests to the API, then statements to the database, then calls to storage or the embedder. Write a number for each hop, with its `file:line`. Then read whatever files the traces did not reach.

Ask of every hop:

**Speed and cost**
- Is it needed for what the user sees, and is it fetched once? Layouts, pages and components can each ask for the same thing.
- Does it grow with the company, the Job, or the whole platform? Work that grows with the platform is the worst kind.
- Do the columns and rows match what is used? Check JSONB and vector columns, and lists without a limit.
- Is there one statement per item in a loop, or awaits in a row that do not depend on each other?
- What does a write make the browser fetch again (`revalidatePath`, `updateTag`, `router.refresh`)?

**Reliability**
- Two people, or a double click, at the same moment: is every read-then-write either conditional or in a transaction?
- It fails halfway: what is left behind in the database, the bucket or the queue, and does a retry do it twice?
- The dependency is slow or down (Postgres, storage, embedder, mail): is there a timeout, and what does the user see?
- The API runs on Cloud Run, scales to zero and has no CPU between requests. What happens to timers, queued jobs, and anything kept in memory?
- Does anything collect rows or files that nobody ever deletes?

Prove what you can. Run read-only SQL, or `EXPLAIN (ANALYZE, BUFFERS)`, on the audit database; try an index or a rewrite inside `BEGIN; ... ROLLBACK;`:

```bash
docker exec -i "$(docker ps --filter publish=5432 --format '{{.Names}}')" psql -U hiring -d farraza_scale
```

Read an installed library's types or docs before you claim how it behaves (`docs/references.md` lists where they are). Never read a `.env` file, and leave ports 3000 and 3001 alone.

## Your report

```markdown
# <unit>

## Flows
| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |

## Candidates
### <short title>
- Where: every `file:line` involved
- Claim: what happens, to whom, and when, in two sentences
- Evidence: Measured (with the numbers and the statement) | Traced (each hop) | Unproven (what would settle it)
- Change: the smallest one that fixes it, and what it costs or risks

## Files
| File | Read | Result |
```

`Files` has one row for every file in your unit, by its full path: read in full or in part, and "nothing" or the candidate's title. The run is refused if a file is missing, so write "not read" with the reason rather than leaving one out.

Zero candidates is an acceptable report. A weak one costs the owner more than a missed one, because someone has to disprove it.

Reply with the number of candidates and their titles, nothing more.
