---
title: "Cost model 2026-11-08: fixed API and Neon cost dominates; request-based Cloud Run breaks the BullMQ worker"
author: Yahia
date: 2026-11-08
branch: main
cost: { minutes: 30, tokens: 179439 }
id: l-9043c44e
scope: repo
status: active
src: agent
touches:
  - docs/feature-backlog.md
  - GLOSSARY.md
  - ".scratch/candidate-matching/layers.md"
---

## Decided
- Stack priced: web on Firebase App Hosting (Vercel Pro as the comparison), API on Cloud Run, Neon Postgres, Cloudflare R2, OpenAI text-embedding-3-small for Layer 3, Sonnet 5.5 for Layer 4, Resend free via @nestjs/mail. Scenario 10/30/50 companies, tier mix 50/30/20 (low/mid/high), Application limits 100/250/500, Layers 1-2 everywhere, Layer 3 mid+, Layer 4 high only. Totals were about $69, $78, $159 a month with an always-on API.
- Cost per Application is tiny (about $0.00006), so the Application limit is a pricing lever, not a cost lever. Layer 4 (about $0.024 per candidate, top 20 per Job) is the only per-use cost worth gating, by a monthly run allowance. Suggested: keep 100/250/500, keep the edit limit flat at 100, lower the 200 MB attachment maximum for everyone.
- Option A (request-based Cloud Run plus Cloud Tasks) was written up in docs/feature-backlog.md, undecided, to be looked at together.

## Tried and ruled out
- Request-based Cloud Run with the BullMQ worker unchanged: request-based billing gives CPU only while a request runs (Cloud Run billing-settings docs), so ADR-0007's worker would stall. This answers ADR-0007's open CPU-always-allocated question.
- Vercel Hobby: non-commercial only, so Pro ($20) was the comparison.
- Neon Free: 100 CU-hours is below one always-on 0.25 CU instance, and 1 GB runs out around month 5.

## Watch out
- Neon compute assumed awake 24/7 because worker polling probably prevents suspend; not verified. Vercel overage, instance counts and CV size (0.5 MB per Application) are guesses, not measured.
- Sonnet 5.5 price ($2/$10 per million) came from third-party sites; Cloud Tasks, Scheduler and idle min-instance prices are from memory.
- Firebase's own sample bill is internally inconsistent on bandwidth. 'use cache: remote' on App Hosting (the web rules say it uses Vercel's Runtime Cache) is untested.
