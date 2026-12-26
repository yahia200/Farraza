---
title: "End-to-end tests use Playwright for both the API and the browser, in their own package, on a throwaway local setup"
author: Yahia
date: 2026-12-26
branch: staging
cost: { minutes: 15, tokens: 309037 }
id: l-85253423
scope: repo
status: active
src: agent
touches:
  - ".scratch/e2e-tests/spec.md"
---

## Decided
The owner approved five choices on 2026-12-26: one Playwright suite tests the API and the browser; it uses Playwright's own Chromium, so a Chrome update can't change a result; it lives in its own package, because it tests both apps; test emails go to a Mailpit container, so the real mail code runs; Playwright's AI agents are left out.
This goes further than the audit-fixes choice of existing test seams only. The web app still gets no unit tests or DOM environment.

In the code: `.scratch/e2e-tests/spec.md` and its 14 tickets; planned package `apps/e2e`, command `pnpm e2e`.

## Tried and ruled out
- Vitest for the API and Playwright for the browser: two setups and two reports for the same running system.
- Playwright's healer agent: it edits a failing test and re-runs it until it passes, which can hide a real bug.
- Playwright's `test.fail()` for known open bugs: it accepts any failure, so a broken setup looks like the known bug. A helper around one assertion is planned instead.
- Preparing the database in Playwright's global setup: Playwright starts its servers before that, and the API can't start without its database.

## Watch out
- The API tests import the built shared package. On 2026-12-26 they all passed on a build older than its source, while type checks of both apps failed. Rebuild first: `pnpm --filter @repo/shared build`.
- `pnpm check-types` skips the API and the web app, and `nest build` leaves out spec files, so nothing type-checks the API's tests until ticket 13 is done.
