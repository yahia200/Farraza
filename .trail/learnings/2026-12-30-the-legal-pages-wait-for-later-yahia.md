---
title: "The legal pages wait for later, and a first privacy page was built and taken out again"
author: Yahia
date: 2026-12-30
branch: feat/workers-ai
cost: { minutes: 5, tokens: 36940 }
id: l-03fe3e0e
scope: repo
status: active
replaces: l-b4b6a0e8
src: agent
touches:
  - ".scratch/workers-ai/issues/05-privacy-page.md"
  - ".scratch/workers-ai/issues/06-switch-on-and-test-in-production.md"
  - ".scratch/workers-ai/spec.md"
  - docs/feature-backlog.md
  - apps/api/src/companies/companies.service.spec.ts
  - apps/e2e/tests/apply-page.spec.ts
  - apps/web/components/Footer.tsx
  - apps/web/components/apply/apply-form.tsx
  - packages/shared/src/companies.ts
---

## Decided
Yahia moved the legal pages (privacy, and maybe terms) to later on 2026-12-30. The first privacy page was finished except for the owner's answers, so it was taken out of the Workers AI branch instead of shipping half-answered. It is needed before the first real applicant is scored in production.
In the code: `docs/feature-backlog.md`, "Legal pages", holds the open questions and the commit to revert to bring the page back.

## Tried and ruled out
- Opening the page in the same tab from the apply form: the answers exist only in the open form, and a browser check showed that they are lost.
- Putting the link inside the questionnaire: its letter and arrow-key shortcuts would act while the link has focus.

## Watch out
- Even with a new tab, the desktop app's built-in browser opened the page in the same one and the answers were lost. Browsers inside chat apps may do the same; none was tested. A panel on the form would avoid it.
- Check the page's text against the code again when it comes back: it describes who sees the data, the hosts and the automatic comparison.
