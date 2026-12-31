---
title: Dashboard feedback is stored in a database table instead of opening an email
author: Yahia
date: 2026-12-31
branch: staging
cost: { minutes: 4, tokens: 103187 }
id: l-f3680c3e
scope: repo
status: active
src: agent
touches:
  - apps/web/components/dashboard/nav-feedback.tsx
  - docs/db-schema/accounts.md
---

## Decided
Yahia decided on 2026-12-31 that "Send feedback" stores the message in its own table instead of opening the person's mail app.
- The form is one text box. No type (problem, idea), because it is one more choice for the sender.
- Each row also has the page they were on, without its query, so that "this is broken" can be understood.
- The feedback stays when its sender's account is deleted, with the sender empty.
- Nothing in the app shows feedback. It is read in the database.

In the code: the table is `feedback`, the route `POST /api/feedback` (10 per 10 minutes), the form `apps/web/components/dashboard/nav-feedback.tsx`. The query to read it is in `docs/db-schema/accounts.md`, 3.30.

## Tried and ruled out
Only weighed, nothing was tried:
- A company column: the page already names the company, and people without a company can send feedback too.
- Reading the page with `usePathname()`: it suspends on pages with a dynamic segment, and the sidebar's frame must stay outside Suspense.

## Watch out
- The table has to exist in production before the new API is released.
- The web build no longer needs `CONTACT_EMAIL`. Only "Add company" and onboarding read it, for each request, so a missing one shows up there and not in the build.
