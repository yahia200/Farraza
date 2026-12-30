---
title: "New applicants are reviewed in a panel over the overview, ten at a time, and opening one fetches only the next one"
author: Yahia
date: 2026-12-27
branch: staging
cost: { minutes: 1, tokens: 2431 }
id: l-f6baa2a1
scope: repo
status: active
replaces: l-f33aaf86
src: agent
touches:
  - apps/api/src/overview/overview.ts
---

## Decided
The owner chose this on 2026-12-27. Clicking a new applicant opens the candidate panel over the company overview instead of the job page. The overview shows the 10 newest, and the separate New applications page is removed. When one is seen it leaves the table, and only the applicant who takes its place is read, never the whole overview or list again. For that the list sits in a layout and only the open candidate in the page: a page renders again when its address query changes, a layout does not. The panel keeps its own ordered list, so Previous still reaches people who left the table. A small row limit on the existing API read is enough; no schema change.

## Tried and ruled out
- List and panel in one page: every Next read the overview again, once or twice (measured on the dev server).
- Next.js intercepting routes: from the overview they would also catch clicks on a job's own candidates page (read in the source, not run).
- Keeping opened rows dimmed in the table: the owner preferred removing them and keeping them in the panel's list.
- A per-member inbox table or stored counter: the unseen read is already indexed and cheap, and a copy would need updating on every submit, move, job close and role change.
- Having the "mark as seen" API call return the next row: it ties the pipeline module to the overview list.

## Watch out
- Key the panel's content by application. Without that, a half-written note and an unsaved rating stayed on screen for the next person, ready to be saved to the wrong one.
- A refresh on return that fetches only the page leaves a list in a layout old. A full router refresh fixed it.
- Saving a note, rating or move reads the whole overview once, because those actions revalidate.
- The total stops at 100, so the browser cannot count down from "99+".
- Two quick opens can ask for the same next row: skip duplicates by id. For interviewers that row may already be under Waiting for your rating.
- One row read 29 database rows against 195 for the overview, but 161 after 100 had been seen, because the read walks past them. Production was not measured.

In the code: `.scratch/new-applications-feed/spec.md` has the design and measurements; `GET .../overview/new-applications?after=<id>` gains `limit`; `NEW_APPLICATIONS_SHOWN` in `apps/api/src/overview/overview.ts`; `refresh-when-shown-again.tsx` (use `router.refresh()`); address `?candidate=<id>&job=<slug>`.
