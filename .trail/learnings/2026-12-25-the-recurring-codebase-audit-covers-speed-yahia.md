---
title: "The recurring codebase audit covers speed, cost and reliability of the API and its web callers, and measures on a rebuildable database"
author: Yahia
date: 2026-12-25
branch: feat/audit-skill
cost: { minutes: 1, tokens: 1903 }
id: l-f7345b20
scope: repo
status: active
src: agent
touches:
  - ".scratch/row-reads/report.md"
  - ".scratch/limits-audit/report.md"
  - apps/api/src/prisma/contract.prisma
---

## Decided
- Owner's choices on 2026-12-25: the audit looks for speed, cost and reliability problems, in the API and the web code that calls it, and proves claims on a large database that a committed script rebuilds.
- Reliability is in because the limits audit's two most important items were possible bugs, not savings. Web callers are in because the biggest request saving of the row-reads pass came from pages, not the API.
- Units follow a user flow from page to SQL, not folders, so one reviewer can see a page fetch the same thing twice.
- Findings and the owner's answers live in one ledger that every run reads first, because one run finds only part of what is there (Cloudflare reports about half for its own audit skill).
- In the code: `.claude/skills/api-audit/` (`units.json`, `scripts/scale-db.mjs`, `scripts/measure.mjs`, `scripts/units.mjs`), `.scratch/api-audit/ledger.md`; earlier passes in `.scratch/row-reads/report.md` and `.scratch/limits-audit/report.md`.

## Tried and ruled out
- Speed and cost only: bugs would be noted only in passing. Security, architecture and test gaps too: a longer, noisier report at several times the cost.
- The whole monorepo: visual components roughly double a run and do not call the API.
- Reading code without measuring, as the limits audit did: its savings stayed estimates. The row-reads pass measured, but its database had no script in git and was lost with the Windows reinstall.
- Logging statements and running them again under EXPLAIN: a rerun can pick another plan. `auto_explain` logs the plan Postgres really used, so `measure.mjs` uses that.

## Watch out
- A change to `apps/api/src/prisma/contract.prisma` that adds a required column or a check can break the seed `scale.sql`, which inserts rows directly.
- `measure.mjs` deletes its own users before each run. Without that, leftover sessions made every route read 2 more rows per run and hid real changes.
- Only GET routes are measured; writes and background jobs are traced by reading.
