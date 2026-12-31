---
title: "Free tier plan: stop storing CV vectors, cache public pages for a week, and cap the database size"
author: Yahia
date: 2026-12-31
branch: staging
cost: { minutes: 14, tokens: 290625 }
id: l-6ba066a3
scope: repo
status: active
replaces: l-fa184292
src: agent
touches:
  - apps/web/components/apply/upload-control.tsx
  - ".scratch/free-tier/spec.md"
  - apps/api/src/applications/applications.service.ts
  - apps/e2e/setup/databases.ts
  - apps/api/src/embedding-match/embedding-match.service.ts
  - packages/shared/src/answers.ts
---

## Decided
Yahia decided on 2026-12-31:
- Stop storing CV vectors. They are about 107 of the 114 KB an Application takes, and only a Re-check reuses them. Ranking does not change.
- Cache public pages for one week instead of one hour, because a visit after an hour wakes the database, which then stays awake 5 minutes.
- Cap the main Neon database at 0.5 CU, his choice over the suggested 0.25.
In the code: `.scratch/free-tier/decisions.md` has the reasons, `docs/adr/0011-cv-vectors-are-not-stored.md` the vectors.
Yahia decided on 2026-12-31 that picking a file only checks it, and all files upload after Send. It wakes the free database about once per applicant instead of twice, and avoids most files of people who never finish. His conditions: CV autofill keeps working, and the applicant sees what is uploading and how much.
Autofill does not depend on the upload, because the browser reads the picked file itself.
In the code: the reasons and build notes are in `.scratch/free-tier/decisions.md`, decision 6.
The free tier spec keeps two things apart that look like one:
- What a manager may allow for a document, and how much of a file the API reads at Send to recognise a Word file. The second keeps its own 20 MB limit, because published forms keep their old limits.
- Emptying the CV vectors table (first release, by hand after the new API runs alone) and dropping it (a later release).
In the code: `maxFileSizeMb('document')` is also used by `mayBeDocxFurtherOn` in `apps/api/src/applications/applications.service.ts`. The spec is `.scratch/free-tier/spec.md`.

## Tried and ruled out
- A 30-day cache: a missed refresh would stay wrong that long, and a week costs only about 4 awake hours a month.
- One byte per vector number: still about 27 KB a CV, and its effect on scores is untested.
- Keeping the upload at the pick: Claude suggested it because upload errors then show early, and Yahia chose Send anyway.
- Dropping the table in the same release: the release run of the end-to-end tests never agrees to losing data, so it is expected to stop there. This was read in the code, not run.
- A new kind of test for these changes: the end-to-end tests, the API service specs and the shared package tests cover them.

## Watch out
- Job edits, Company settings and logo uploads refresh the public page only after a clear success, so a lost reply leaves it old. A longer cache needs those fixed first or with it.
- The re-embed command reads `chunker_version` from `cv_chunk_embeddings`. Copy it to `application_match_scores` before dropping the table.
- December's usage was one person, so it says nothing about load. The daily ceilings are simulated.
- One function in `apps/web/components/apply/upload-control.tsx` checks the file, starts reading the CV and uploads it. Move only the upload.
- A file step counts as answered by its uploaded file's id, which does not exist before Send.
- A second Send must reuse files that already finished, because upload links are limited per visitor.
- A scoring run on an older Requirements version throws "No vector for a Requirement" when its stored vectors are deleted halfway. Use the ones in memory.
- A file answer only has to look like a UUID to pass the shared answer check, so an id made up in the browser passes too. It must be swapped for the real file id before Send.
In the code: `upgradeDatabase` in `apps/e2e/setup/databases.ts`, `ensureRequirementVectors` in `apps/api/src/embedding-match/embedding-match.service.ts`, `UUID` in `packages/shared/src/answers.ts`.
