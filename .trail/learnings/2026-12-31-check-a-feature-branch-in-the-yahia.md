---
title: "Check a feature branch in the browser with production builds, invented settings and a scratch database"
author: Yahia
date: 2026-12-31
branch: feat/beta
cost: { minutes: 63, tokens: 390430 }
id: l-33e6ef1b
scope: repo
status: active
src: agent
touches:
  - ".scratch/beta/issues/02-beta-badge-promise-and-feedback-link.md"
  - ".scratch/beta/issues/08-a-full-job-stops-taking-applications.md"
  - ".scratch/beta/issues/09-hr-sees-that-a-job-is-full-or-nearly-full.md"
  - apps/e2e/tests/full-job.spec.ts
  - "apps/web/app/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/layout.tsx"
  - apps/web/components/dashboard/jobs/columns.tsx
  - apps/web/components/dashboard/jobs/job-status-badge.tsx
  - apps/web/components/ui/badge.tsx
  - apps/web/lib/dal.ts
  - GLOSSARY.md
---

## Decided
- For the beta run, the integration branch was checked as production builds of both apps, on the ports of the end-to-end setup, against a scratch database. The owner's dev servers, their database and their env files stayed untouched.
- A production build matters for public pages: whether a cached page changes when a job fills up is a question about the real cache, not about dev mode.

In the code: the API settings came from `apiEnv` in `apps/e2e/setup/settings.ts`, with `NODE_ENV=development` and no `SMTP_URL`, so emails (and their links) are printed to the API's log. The API ran as `node dist/main.js` in `apps/api` on 3101, the web app with `next build` and `next start -p 3100`, with `API_URL`, `INTERNAL_API_SECRET` and `CONTACT_EMAIL` passed inline. The database is made with `prisma(['db', 'update', '--db', dbUrl(name), '--no-advance-ref', '--yes'])` from `scripts/local-db.mjs`.
A link styled as an outline button gets its classes through the merge helper, as the Google sign-in link does. The Button component merges by itself, so only links styled by hand need this.

In the code: `cn(buttonVariants({ variant: 'outline' }))`, not `buttonVariants({ variant: 'outline' })` alone. `buttonVariants()` returns both `border-transparent` (base) and `border-border` (outline), and the order in the stylesheet decides which one wins. `cn` drops the first.

## Tried and ruled out
- Waiting for each ticket's author to check its own screens: worktrees share the same two dev ports, so one person checks the merged branch instead.
- Filling a job with the end-to-end helper: it refuses every database but its own, on purpose. The scratch database needs its own copy of the statement.
Checking such a button only in light mode. It looked right there, because the outline style has a background of its own in light mode. In dark mode that background is transparent, so the button looked like plain text.

## Watch out
- An integration worktree made with plain `git worktree add` has no env files, so `pnpm dev` does not start there.
- Merging the next ticket means building both apps again.
- Drop the scratch database at the end.
- Look at every new link that is styled as a button in dark mode too.
- Inside an alert's description every link is also underlined, so a button link belongs outside it.

In the code: seen in `company-creation-refused.tsx` and in the public job's `not-found.tsx`.
