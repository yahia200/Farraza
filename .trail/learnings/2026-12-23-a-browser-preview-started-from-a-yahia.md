---
title: "A browser preview started from a worktree runs the main folder's code"
author: Yahia
date: 2026-12-23
branch: feat/dashboard-overview
cost: { minutes: 1, tokens: 1421 }
id: l-80155c50
scope: repo
status: active
src: agent
touches:
  - apps/web/package.json
  - apps/api/package.json
---

## Decided
When checking a feature that lives in a separate worktree in the built-in browser, confirm which folder the dev servers run from before trusting what you see. This bears on `apps/web/package.json` and `apps/api/package.json` dev scripts.

## Tried and ruled out
Starting the servers with the usual preview names ran the main checkout, on its old branch, so the new pages looked missing and the console errors were from the wrong code. Pointing temporary entries at the worktree worked; they were removed afterwards.

## Watch out
The launch config that is read is the main checkout's, not the worktree's, and it is a tracked file: save a copy before editing it and restore it when done.

In the code: `.claude/launch.json`; temporary entries used `pnpm --dir .claude/worktrees/<name> --filter <app> dev`. A worktree also needs its env files (copied by `.worktreeinclude` only for worktrees Claude creates) and `pnpm install`.
