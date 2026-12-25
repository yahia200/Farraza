---
title: "Test run on 38 software-developer CVs: Layer 3 cutoffs 0.65/0.50 are too high, name finder and mammoth footers fail"
author: Yahia
date: 2026-11-09
branch: main
cost: { minutes: 20, tokens: 369754 }
id: l-4ba8b0ef
scope: repo
status: active
src: agent
touches:
  - test/cvs/software-developer/expected-contacts.json
  - packages/shared/src/embedding-match.ts
  - packages/shared/src/cv-name.ts
  - packages/shared/src/cv-contacts.ts
  - packages/shared/src/cv-autofill.ts
  - packages/shared/src/requirements.ts
  - apps/api/src/embedding/ollama-embedder.ts
---

## Decided
Ground truth lives in test/cvs/software-developer/expected-contacts.json (contacts, a rating per CV, and layer3Expected bands/rank) with the Job in job.json. It is one rater (Claude), from the text layer only; the Layer 2 bands were drafted from the keyword grid, so Layer 2 agreement looks better than it is. Layer 3 bands are independent of the embedder.
Layer 3 calibration (qwen3-embedding:0.6b, 304 cells = 38 CVs x 8 keyworded Requirements): current cutoffs 0.65 strong / 0.50 weak give balanced accuracy 0.37 and say strong for 1 of 101 strong cells. Best pair is weak below 0.415 and strong from 0.47; leave-one-CV-out balanced accuracy 0.62 (accuracy 0.67), strong-min 0.47 in all 38 folds, weak-max 0.40 to 0.42. Recommended, not applied: constants in packages/shared/src/embedding-match.ts left unchanged until the owner decides.
Ranking: Spearman of Layer 3 overall vs my rank 0.81, top 10 overlap 8/10.
Contacts (real extractor, browser-faithful reading): email recall 0.94, phone 12/12, name 26/38, location recall 0.33.

## Tried and ruled out
Per-Requirement cutoffs (0.608) and per-Requirement z-scores (0.515) do not beat one global pair (0.613) under the same leave-one-CV-out test, so keep one pair.
The layout bonus changed no name result on any of the 38 CVs.

## Watch out
Layer 3 ranks topic not level: two students (both rated 2) came out 6th and 7th. QA/tester CVs score strong on the automated-tests Requirement by topic.
Name finder (packages/shared/src/cv-name.ts): NAME_SCAN_LINES is 10, so names on later lines are never seen (two-column templates put the name last, line 60 and 68); a name split over two lines (first name above surname) fails the 2-word gate; Bachelor of Science passes the gate and wins (ROLE_WORD has no degree words).
Location (cv-contacts.ts): a contact line with email, phone and city on one line is not split (Brooklyn, NY missed); NOT_PLACE_WORDS lacks Administrator; a capitalised comma list such as Enhancements, Forms,Idoc RFC is read as a place.
mammoth extractRawText ignores DOCX footers, so the DOCX CV lost its email and website. packages/shared/dist was stale at one point (a keyword-less Requirement read as a miss); rebuild with pnpm --filter @repo/shared build before testing.
Scripts were throwaway in the scratchpad (extract, compare-contacts, layer2, embed, calibrate, perreq); not in the repo.
