---
title: "The beta allows one company per owner, 20 companies in total with a waiting list, and 100 applications per job"
author: Yahia
date: 2026-12-31
branch: staging
cost: { minutes: 26, tokens: 214108 }
id: l-4789d3e9
scope: repo
status: active
src: agent
touches:
  - ".scratch/beta/decisions.md"
  - ".scratch/beta/spec.md"
  - apps/e2e/setup/settings.ts
---

## Decided
Yahia decided on 2026-12-31, before anything was built:
- An account can own one company but be a member of any number. Existing owners of several keep them.
- 20 companies in total, because all of them share one free plan. After that people join a waiting list and are let in oldest first, with a reserved place.
- 100 applications per job during the beta instead of the planned 200. The limit for changing requirements stays at 100 too, so both are reached together.
- A verified email is needed before creating a company.
- The privacy page does not hold up the beta. It has to be live before the app is marketed.
In the code: `.scratch/beta/decisions.md` has every decision with its reason.
- Yahia chose on 2026-12-31 that the end-to-end run starts a second API with the company limit at 0, on the same test database. It proves blocked creation, the waiting list and letting people in against a real Postgres. Not built yet.
- The main test API gets a very high limit. The web app keeps talking to that one, so the "beta is full" screens are checked by hand.
In the code: `.scratch/beta/spec.md`, "Testing Decisions"; the API's test settings are `apiEnv` in `apps/e2e/setup/settings.ts`.

## Tried and ruled out
Only weighed, nothing was tried:
- Belonging to one company in total: an owner could never help in a second one.
- A unique database rule for one company per owner: clashes with existing owners keeping several.
- Raising the total to let waiting people in: newcomers could take the places first.
- Starting with zero companies until the privacy page is live.
Only weighed: service tests with an in-memory database alone. They need no new setup, but can't show that the waiting list's queries work.

## Watch out
- Public pages are cached for a week, so a job that fills up has to refresh its page.
- Files upload before the application is sent, so the limit has to be checked when an upload link is requested as well.
- A company's web address can't be changed and a company can't be deleted, so a typo now uses up someone's only company.
- All end-to-end tests share one running API, so a low limit there would stop the other tests from creating companies.
- The test API runs in production mode, where the company limit is planned to be required. Without it, the API won't start.
