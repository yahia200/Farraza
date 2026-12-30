---
title: "/implement-spec Layer 3: owner starts Docker; DB-touching implementers use a scratch database, not hiring"
author: Yahia
date: 2026-11-08
branch: feat/embedding-match
cost: { minutes: 4, tokens: 112994 }
id: l-7fbe5a44
scope: repo
status: active
src: agent
touches:
  - ".scratch/candidate-matching/layer3-embeddings-notes.md"
  - ".scratch/candidate-matching/layer3-spec.md"
  - ".scratch/candidate-matching/layers.md"
  - ".scratch/embedding-match/issues/01-float-array-column-gate.md"
  - ".scratch/embedding-match/issues/02-scoring-maths-in-shared.md"
  - ".scratch/embedding-match/issues/03-embedder-and-ollama-implementation.md"
  - ".scratch/embedding-match/issues/04-optional-keywords-end-to-end.md"
  - ".scratch/embedding-match/issues/05-edit-limit-locks-requirements.md"
  - ".scratch/embedding-match/issues/06-an-application-can-be-scored.md"
  - ".scratch/embedding-match/issues/07-submit-queues-scoring.md"
---

## Decided
- Layer 3 run (2026-11-08): Docker Desktop was stopped, which blocked ticket 01 (Float[] gate) and the DB parts of 06/07. The owner chose to start Docker (and compose) themself. Implementers touching Postgres create a scratch database on `farraza-db-1` (for example `layer3_gate_01`), pass an inline `DATABASE_URL`, and drop it afterwards, so the owner's `hiring` dev data is never touched.
- The integration branch `feat/embedding-match` (worktree `.claude/worktrees/embedding-match-integration`) starts with one docs commit holding the uncommitted spec, tickets, ADR-0008, glossary and backlog edits, because worktrees only see committed files.

## Tried and ruled out
- The agent launching Docker Desktop/compose itself: it is the owner's machine and an earlier run left stray `agent-*` containers; the owner starts it.
- Skipping the DB gate and leaving `prisma db update` to the owner: would have left 01 unverified and blocked everything downstream.

## Watch out
- The identical Layer 3 docs remain untracked in the main checkout; merging `feat/embedding-match` into main may stop on them until they are deleted or committed.
