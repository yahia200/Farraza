---
title: "The 19 'Now' audit fixes go in one spec, and the web app still gets no tests of its own"
author: Yahia
date: 2026-12-25
branch: staging
cost: { minutes: 1, tokens: 1652 }
id: l-b242050e
scope: repo
status: active
src: agent
touches:
  - ".scratch/api-audit/ledger.md"
---

## Decided
The owner chose to put all 19 audit findings marked "Now" in one spec, rather than one theme at a time. The case put to them: that order was already accepted, and the fixes that must be built together stay in one place.
The owner also chose to test through the existing seams only: API service specs with an in-memory fake repository, and shared package tests. Web decisions that are pure logic move into the shared package and are tested there. The rest gets a written browser check with forced failures.

In the code: `.scratch/audit-fixes/spec.md`; findings in `.scratch/api-audit/ledger.md`. A-24 (which fields to send) and A-43 (which outcomes refresh the public page) become pure functions in `packages/shared`.

## Tried and ruled out
Offered and not chosen (the owner gave no reasons):
- A smaller spec for one theme: failures and page cache, lost colleague work, or applicant CV and submit. The last two mix "Now" and "Next" findings.
- Adding Vitest and a DOM environment to the web app. It would catch regressions a browser check misses, but adds dependencies and a third seam to maintain.

## Watch out
- A refresh of the whole site after sign-in also clears public pages, which hides pages left stale by a lost reply. Narrow that refresh only together with refreshing public pages after a lost reply (A-47 with A-43).
- A move from the board must send the column the card is shown in, including the person's own move in progress. The server's column would wrongly refuse a second quick move of the same card (A-23).
- An API that does not know a new request field answers 400, so the API is deployed before the web app for A-23 and A-48.
