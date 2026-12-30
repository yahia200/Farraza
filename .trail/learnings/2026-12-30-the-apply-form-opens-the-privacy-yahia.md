---
title: "The apply form opens the privacy page in a new tab, and browsers that ignore new tabs lose the answers"
author: Yahia
date: 2026-12-30
branch: feat/workers-ai
cost: { minutes: 21, tokens: 150006 }
id: l-b4b6a0e8
scope: repo
status: active
src: agent
touches:
  - ".scratch/workers-ai/issues/05-privacy-page.md"
  - apps/api/src/companies/companies.service.spec.ts
  - apps/e2e/tests/apply-page.spec.ts
  - apps/web/app/(public)/privacy/page.tsx
  - apps/web/components/Footer.tsx
  - apps/web/components/apply/apply-form.tsx
  - packages/shared/src/companies.ts
  - ".scratch/workers-ai/issues/01-cloudflare-embedder-and-settings.md"
  - ".scratch/workers-ai/issues/02-score-inside-the-submit.md"
  - ".scratch/workers-ai/issues/03-recheck-driven-by-the-page.md"
---

## Decided
The privacy link on the apply form opens a new tab, because an applicant's answers exist only in the open form and are not saved on the device. The page is written for applicants only, and leaves how long data is kept and whom to contact open until Yahia answers.
In the code: `apps/web/components/apply/apply-form.tsx`, `apps/web/app/(public)/privacy/page.tsx`, ticket `.scratch/workers-ai/issues/05-privacy-page.md`.

## Tried and ruled out
- Opening the page in the same tab: a browser check showed that the answers are lost.
- Putting the link inside the questionnaire: its letter and arrow-key shortcuts would act while the link has focus.

## Watch out
- The desktop app's built-in browser ignored the new tab, opened the page in the same one, and going back had lost the answers. Browsers inside chat apps may do the same; none was tested. Showing the text in a panel on the form would avoid it; that has been suggested to Yahia, not decided.
- The page names the production hosts from the repo's docs, not from the live accounts.
- The text describes scoring on Cloudflare during the submit, so it is only true once the rest of the Workers AI tickets are live.
