---
title: "Demo company CVs are real generated PDFs, and match scores are left to Re-check"
author: Yahia
date: 2026-12-30
branch: staging
cost: { minutes: 39, tokens: 381007 }
id: l-2d064699
scope: repo
status: active
src: agent
touches:
  - apps/api/scripts/cv-pdf.ts
  - apps/api/scripts/wizardlly-cvs.ts
  - apps/api/scripts/seed-wizardlly.ts
  - apps/api/scripts/top-up-wizardlly-prod.ts
  - apps/api/.env.prod-seed
---

## Decided
The owner wants every demo job to have Requirements and most applicants to have a CV. Each CV is a small PDF generated from plain text and uploaded to the local bucket. The stored CV text is the lines that were printed, because the seed has no browser to read the file. Requirement results come from the same check a real submit uses, never typed in by hand.

Embedding match scores are left out, because they need the embedder: use Re-check on a job where that layer is on.

In the code: `apps/api/scripts/seed-wizardlly.ts`, `wizardlly-cvs.ts` (what each CV says), `cv-pdf.ts` (PDF and text).
Yahia chose (2026-12-30) about 60 applicants, every one written by hand, seen locally first and then added to production. It went from 25 to 60, 51 of them with a CV.

Production never gets the local seed, which deletes and rebuilds the company. A separate script adds only what is missing, says what it would do unless told to apply, and can be run again. It finds jobs by slug and people by email, and pairs questions, options and screening rules by their text, because production has ids of its own. It stops when the texts differ.

In the code: `apps/api/scripts/seed-wizardlly.ts` (people), `wizardlly-cvs.ts` (CVs), `top-up-wizardlly-prod.ts` (`--apply` to write). The owner fills in `apps/api/.env.prod-seed` for a run and deletes it afterwards.

## Tried and ruled out
Not tried, only weighed: committing 21 binary files, or adding a PDF library just for demo data.
- About 120 applicants mixed from pools of names and lines: offered as the recommendation, not chosen. Lines would repeat between people.
- About 300: not chosen. The busiest job would also pass 100 applicants, which locks its Requirements.
- Copying the rows into production with SQL, as was done for the first 25: it can't upload the CV files.

## Watch out
- Keyword matching is literal, so a keyword split over two printed lines does not match. That is why the PDF maker refuses a long line instead of wrapping it.
- After changing the PDF layout, read the files back with `unpdf` (the web app's reader) and compare with `cv_texts.text`. On 2026-12-30 all 21 were identical.
- `pnpm check` does not lint or type-check `apps/api/scripts`; run both on the scripts by hand.
- A re-seed deletes changes made by hand in the demo company. Test on a scratch database and bucket by setting `DATABASE_URL`, `S3_ENDPOINT` and `S3_BUCKET` for the run.
- The script does not update or remove people already in production. Editing an existing applicant or CV here changes only the local company.
- Applicants of Broomstick Mechanic and Owl Postmaster must be over 14 days old, or those jobs stop showing as quiet on the overview. In production the dates are fixed at the time of the run, so they age.
- Rehearse on a local copy with production's schema. To compare two databases, replace ids by their text and sort the keys: jsonb does not keep key order.
- `trail check` may flag applicants' answers as conflicts, because it matches ordinary words such as "three" and "name".
