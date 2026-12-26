---
title: "A lint config that is never read looks like protection, so every new check is broken on purpose once"
author: Yahia
date: 2026-12-26
branch: chore/agent-environment
cost: { minutes: 24, tokens: 330816 }
id: l-02e68b6d
scope: repo
status: active
src: agent
---

## Decided
- `pnpm check` runs before every push (a Git hook) and on GitHub. It was only run when someone remembered it.
- Lint warnings fail the check, and a forgotten `await` is an error in the API and the end-to-end tests.
- The two large guides are split by feature, each with a table of its guides at the top.

In the code: `.githooks/pre-push`, `.github/workflows/check.yml`, `apps/api/.oxlintrc.json`, `.claude/rules/`.

## Tried and ruled out
- Keeping `apps/api/oxlint.json`: oxlint only finds `.oxlintrc.json` by itself, so that file had never been read.
- A reminder after an edit for an outdated Prisma contract: it doesn't fire when a file is changed through the shell. `check-contract` compares the files instead.

## Watch out
- The type-aware lint needs `@repo/shared` built, or it reports imported types as errors.
- A guide loads when a matching file is read, not when the shell changes it.
