---
name: api-audit
description: Audit the whole API and the web code that calls it for speed, cost and reliability. Report only.
argument-hint: "[changed | deep | unit names]"
disable-model-invocation: true
---

# API audit

Audit the code as it stands, not a diff. You are the **coordinator**: you measure, hand out units, get every claim checked by someone who did not make it, and write the report. Reviewers read the code. The only files a run changes are in `.scratch/api-audit/`; fixes are a separate job the owner starts after reading the report.

Three things carry over between runs, and each run leaves them better:

- `.scratch/api-audit/ledger.md`: every finding so far and what the owner decided about it.
- `.scratch/api-audit/coverage.json`: which unit was last reviewed, at which commit.
- `.scratch/api-audit/<YYYY-MM-DD>/`: one folder per run (the **run folder**) with its measurements, unit reports and report.

One run finds only part of what is there; the ledger is what makes repeated runs add up. A run that finds nothing new is a good result, so report it as one.

Arguments, given as `$ARGUMENTS`: nothing means every unit. `changed` means the units whose files changed since their last review. Unit names mean those units. `deep` gives every chosen unit two reviewers who work without seeing each other.

## 1. Prepare

1. Read `bar.md` in this folder. If the owner has not filled it in, ask for it and stop: without a bar, every run argues about taste.
2. Read the ledger. Read the newest run folder's `report.md`, if there is one.
3. Run `node .claude/skills/api-audit/scripts/units.mjs`. If it says files are in no unit, give each one a unit in `units.json`, by the user flow it serves, and run it again.
4. Create the run folder. Tell the owner the commit, the units you will review and the number of agents that means, then carry on.

Done when: `units.mjs` exits 0 and the run folder exists.

## 2. Measure

Docker must be running, with the project's Postgres on port 5432.

```bash
pnpm --filter @repo/shared build && pnpm --filter api build
node .claude/skills/api-audit/scripts/scale-db.mjs
node .claude/skills/api-audit/scripts/measure.mjs <run folder>/baseline.json [<previous run folder>/baseline.json]
```

This rebuilds `farraza_scale` (50k Applications, `company-1` with 10k of them) and records what every GET route costs. Save the printed table as `<run folder>/baseline.md`. With a previous run, a route whose rows, statements or buffers grew is a candidate finding before anyone reads code: `git log` between the two commits says what caused it.

What the numbers leave out: write routes, background jobs, object storage, network time, Neon and Cloud Run. `ms` is local, so compare it only with another local run.

If the database cannot be started, carry on, say so at the top of the report, and label nothing "Measured".

Done when: every GET route has a row or is listed as not measured with a reason.

## 3. Review the units

Start one general-purpose subagent per unit, in parallel, all in one message. Give each:

- the unit's id, its flow (from `units.json`) and the run folder;
- the instruction to read and follow `.claude/skills/api-audit/reviewer.md`.

Each writes `<run folder>/units/<unit>.md`. For `deep`, the second reviewer writes `<unit>-2.md`, and neither is told about the other.

Then run `node .claude/skills/api-audit/scripts/units.mjs mark <run folder> <unit>...`. It refuses a unit whose report leaves out any of its files; send that reviewer back for the ones it names.

Done when: `mark` has accepted every chosen unit.

## 4. Look across units

A unit reviewer cannot see what two units do together. Do this pass yourself, from the reports' flow tables:

- one page or action whose layout, page and components fetch the same thing in different units;
- work every request pays (session, membership, throttling), multiplied by requests per page;
- the same rule or query kept in two places that can drift apart;
- what happens to work in flight when the instance is stopped, and what a cold start costs the first visitor;
- a problem found in one unit that the same pattern causes in others: search for the pattern.

Done when: each of the five has a finding or a one-line "looked, nothing" in `<run folder>/units/cross.md`.

## 5. Check every candidate

1. Merge candidates with the same root cause. Match the rest against the ledger: one already **declined** or **rejected** is dropped unless its "Reopen when" has come true. One that is still **open** keeps its id.
2. Give the rest to fresh general-purpose subagents, about four candidates each, with the instruction to read and follow `.claude/skills/api-audit/verifier.md`. Pass on the claim and the places it names. Leave out the reviewer's reasoning and confidence, so the verifier has to find its own.
3. Apply `bar.md` to what was confirmed.

Done when: every candidate is confirmed, unproven, rejected, or dropped for a ledger entry you can name.

## 6. Report

Write `<run folder>/report.md`, for an owner who has not seen the code this week:

1. **Verdict**: two or three sentences, with the commit, what was not covered and what was not measured.
2. **Possible bugs first**, then speed and cost, ordered by what they save against their effort. For each: id, what happens in plain words, `file:line`, evidence (**Measured**, **Traced** or **Unproven**) with the numbers, the change, its effort (S, M, L), what it costs or risks, and the doc that backs it (`CLAUDE.md`, "Working agreement").
3. **Since the last run**: fixed, grown, still open.
4. **Checked and left alone**: one line each, with the reason.
5. **Questions for the owner**: only the ones that change a recommendation.

Update the ledger: new findings as **open**, rejected ones with the reason, and open ones that are gone as **fixed** with the commit.

End by asking the owner to accept or decline each finding, in one message. Record each answer in the ledger; for a declined one, ask what would change their mind and write that as "Reopen when". Accepted findings go through the usual `/to-spec` and `/to-tickets`, and `measure.mjs` on the finished branch shows whether they worked.
