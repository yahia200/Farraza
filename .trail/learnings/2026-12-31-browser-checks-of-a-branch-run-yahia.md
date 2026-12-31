---
title: "Browser checks of a branch run on the end-to-end suite's own servers, without running its tests"
author: Yahia
date: 2026-12-31
branch: feat/free-tier
cost: { minutes: 24, tokens: 320203 }
id: l-28c464f4
scope: repo
status: active
src: agent
touches:
  - ".scratch/free-tier/issues/07-a-picked-file-counts-as-the-answer-before-it-is-uploaded.md"
  - ".scratch/free-tier/issues/04-each-score-remembers-how-its-cv-was-cut.md"
  - apps/api/src/embedding-match/reembed.repository.ts
  - apps/api/src/embedding-match/reembed.service.spec.ts
  - apps/api/src/embedding-match/reembed.service.ts
  - packages/shared/src/embedding-match.ts
  - apps/api/migrations/app/refs/db.json
  - apps/api/migrations/snapshots/bff92994e4d66e256f780bbf9b255e59223028bb9547e478a9487b9674df1540/contract.d.ts
  - apps/api/migrations/snapshots/bff92994e4d66e256f780bbf9b255e59223028bb9547e478a9487b9674df1540/contract.json
  - apps/api/scripts/fill-chunker-versions.sql
---

## Decided
- To look at an unmerged branch in the browser, start the apps with the end-to-end suite's setup code and run no tests. It has its own database, buckets and ports and reads no .env file, so the owner's data and a remote database can't be reached. The rule that the suite runs only before a push to main still holds.
- A small storage proxy in front of the local bucket gives a slow connection or a failed upload on demand. It must pass the Host header on unchanged, or the signed upload links stop working.
- Only a call that was really made counts as a lost reply. Otherwise a visitor with a malformed cookie could clear any company's cached public pages, because the call fails before it is sent.
In the code: `takeLock`, `recreateEmptyDatabase`, `applyContract`, `prepareBuckets`, `startServer(apiServer({ S3_ENDPOINT }))` and `webServer()` in `apps/e2e/setup/`; `createCompany` and `createJob` in `apps/e2e/support/data.ts`. The cookie rule is `apiFetchOrNoReply` in `apps/web/lib/api.ts`.
The reason goes in the file's own row. The questionnaire blocks Next and Send on a question that has an error until its answer changes, so with an error there the applicant could never retry the same file.
In the code: `sendApplication` in `apps/web/components/apply/apply-form.tsx`; the blocking is `validate` in `apps/web/node_modules/@shadcn/react/dist/questionnaire/index.js`.

## Tried and ruled out
- The normal dev servers from a worktree: the browser pane's launch config starts the main checkout's code, and `apps/api/.env` may name a remote database.
- Dropping the connection to fake a failed upload: the browser quietly sent the file again and the application went through. Answer with an HTTP error (503) instead.

## Watch out
- It holds the suite's lock and empties the suite's database, so it can't run beside `pnpm e2e`. Stop it by its own stop call, so that the lock and the mail container are released.
- A file question needs `maxDurationSeconds: null` for documents and images, or the form is refused.
- Don't merge into the worktree while it is building.
- The cookie hole was found by reading the code. Its end-to-end test is written but has not been run yet.
- On the last question, Skip also sends the application. An optional last question left empty can't be passed with Send.
- At 375 px Skip covers part of Previous on that question. This was there before the uploads moved to Send, and is not fixed.
