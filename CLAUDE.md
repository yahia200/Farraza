# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Working agreement (read this first)

This is a learning project. The owner is building it to learn and grow, and wants to understand and own every decision. These rules override the default habit of quietly picking a sensible option and moving on.

1. **Don't decide silently.** When a task involves a real choice (a library, a pattern, an API shape, a schema change, file layout, error handling, any trade-off), state the options, which one you recommend, and why. Include a doc reference where one exists. For significant or hard-to-reverse decisions, or when there's no clear conventional answer, ask before implementing. If a choice simply follows an existing pattern in this repo, you don't need to discuss it, but say which pattern you followed.
2. **Back every tool and decision with docs.** Every library API, CLI command, or config option you use or introduce needs a reference the owner can read: a local path or URL from `docs/references.md`, ideally narrowed to the specific page or section. Prefer the version-matched local docs. Name the exact doc path or URL **in the explanation itself** — not a vague "the docs say so" or "per the documentation" — so the owner can open it. If you couldn't find a reference and are going from memory, say so explicitly.
3. **Follow current conventions, not remembered ones.** The installed versions are newer than your training data, so your memory of an API is probably stale. Before using any library API, CLI flag, or config option, read its installed-version source: the `.d.ts` types or the bundled docs for the version in this repo's `node_modules` (see `docs/references.md`), not what you remember. If you are recalling an API from memory without having opened its installed docs this session, say so and verify before relying on it. Follow the conventions the installed version recommends, heed deprecation notices, and if existing code here deviates from current convention, point it out instead of copying it.
4. **Explain every file change.** End each task with a list of every file you created, modified, or deleted, each with a one-line explanation of what changed and why.

## What this is

Farraza is a multi-tenant hiring-pipeline SaaS (a small ATS). Companies create jobs, build a versioned application form per job, publish a public apply page, and move applicants through a stage pipeline. It is a pnpm + Turborepo monorepo:

- `apps/api`: NestJS 12 REST API (ESM), Prisma 8 ORM on PostgreSQL. Most of the code lives here.
- `apps/web`: Next.js 16 frontend (App Router, Tailwind v4, shadcn `base-luma` on `@base-ui/react`). The landing page, accounts, the dashboard of a Company, and the public apply pages.
- `apps/e2e`: the Playwright suite that runs both apps for real (`pnpm e2e`). How to run it, write a test and explain a failure: the `e2e` skill.
- `packages/shared` (`@repo/shared`): Zod schemas and pure logic for form fields and answers, used by both apps.
- `packages/typescript-config`, `packages/eslint-config`: shared configs.

`apps/*/README.md` are unmodified starter boilerplate. Ignore `.turbo-clone-temp/`, a stray clone of the Turborepo source repo that isn't part of the project.

## Documentation references

Where to read about each tool, with its installed version: `docs/references.md`. Look the tool up there before you use, change or explain its API, command or config. Local docs come first, because they match the installed version. Prisma 8 differs most from older knowledge: there is no `PrismaClient`, no `prisma generate` and no `schema.prisma`.

## Commands

Run from the repo root unless noted. Node >= 26, pnpm 12.

```bash
docker compose up -d                 # Postgres 17 on :5432 (user/pass/db: hiring) + RustFS S3 on :9000 with the dev bucket and its CORS rules (docker/rustfs-cors.json) and the public logo bucket with its read-only policy (docker/rustfs-public-policy.json); re-apply both with `docker compose up createbuckets`
pnpm dev                             # all apps (builds @repo/shared first via ^build)
pnpm --filter api dev                # API only, watch mode
pnpm --filter web dev                # web only, http://localhost:3000
pnpm check                           # after every change: lint, types, unit tests and an up-to-date Prisma contract, on a fresh build of @repo/shared (add --continue to see every failure). Runs before every `git push` too (.githooks/pre-push)
pnpm e2e                             # once, when a change is finished: end-to-end tests of both apps on databases and buckets of their own; needs Docker and no `pnpm dev`. Use the `e2e` skill
pnpm build | pnpm lint | pnpm check-types
pnpm format                          # prettier over the whole repo
```

Environment variables: `docs/environment.md`. Read it before you add or rename one: the API refuses to start on a missing one, and the web build only sees those listed in `turbo.json`. All API routes are under the `/api` prefix.

The API imports `@repo/shared` from its built `dist/`. After changing `packages/shared`, rebuild it (`pnpm --filter @repo/shared build`) or keep `pnpm dev` running, which watches it.

Unit tests use Vitest. API tests match `**/*.spec.ts` and sit next to the code they cover. Shared tests match `*.test.ts`. End-to-end tests use Playwright and are in `apps/e2e/tests/`; the web app has no other tests. Which kind a change needs: "Which test a change needs" in `.claude/rules/api.md` and `.claude/rules/web.md`.

```bash
pnpm --filter @repo/shared test
pnpm --filter @repo/shared exec vitest run src/answers.test.ts        # single file
pnpm --filter api test
pnpm --filter api exec vitest run src/path/to/file.spec.ts -t "name"  # single test
```

API specs test a service through its public methods, with the real service and real authorization policies wired to a hand-written in-memory fake of the repository (`src/jobs/jobs.service.spec.ts` is the pattern to copy). They need no database: `vitest.config.ts` sets a dummy `DATABASE_URL` so importing a service doesn't build a client against the real one. `packages/shared` has the pure-logic test suite.

Linting: the API and the end-to-end tests use **oxlint** (`.oxlintrc.json` in each; a forgotten `await` is an error) and the web app uses ESLint. A warning fails too. API Prettier config: single quotes, trailing commas.

## Database

The schema is `apps/api/src/prisma/contract.prisma`; `docs/db-schema.md` explains it and says where each table is. Commands, query style and how to change the schema: `.claude/rules/api/database.md`.

## App-specific rules

Architecture notes are path-scoped rules, which load when you read a file of that area. Each of these two starts with a table of the guides for single features:

- **`apps/web` (Next.js 16):** `.claude/rules/web.md` — UI rules, backend-for-frontend, DAL, route groups, Base UI gotchas.
- **`apps/api` (NestJS 12) and `packages/shared`:** `.claude/rules/api.md` — per-feature layering, auth/tenancy/authorization, concurrency conventions, domain flow.

Before cross-cutting work, or when you change files through the shell, open the guide yourself.

Reviews also use `CODING_STANDARDS.md`.

## Conventions

- **Commit messages** follow Conventional Commits: `<type>(<scope>): <subject>`.
  - Type is one of `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `build`.
  - Scope is the app or feature touched: `jobs`, `auth`, `forms`, `applications`, `pipeline`, `companies`, `web`, `api`, `shared`, `db`, `storage`, `deps`, `e2e`. Examples: `feat(jobs): add status filter`, `fix(auth): relay session cookie on sign-out`.
  - One logical change per commit; keep the subject in the imperative and under ~72 chars.
- **Branches.** `main` is production and `staging` is where finished work lands first. Start branches from `staging`, merge them into `staging`, and release by merging `staging` into `main`. See `docs/branching.md`.
- **Worktrees per session.** Each parallel desktop session runs in its own git worktree under `.claude/worktrees/` on its own branch, so sessions don't collide. A worktree is a fresh checkout: `.worktreeinclude` copies the `.env` files in automatically, but you must run `pnpm install` in a new worktree before `pnpm dev` works. Two sessions can't both bind ports 3000/3001, so only run dev servers in one at a time. Remove every worktree you made, your subagents' included, as soon as its branch is merged or its work is dropped: `docs/branching.md`, "Remove a worktree" (Git alone leaves the folder behind).
- `AGENTS.md` (root) and `apps/web/AGENTS.md` contain blocks managed by `turbo` and `next dev` that get re-added automatically. Leave them in place.
- **Agent skills from dependencies.** `pnpm-workspace.yaml` has a `permissions` block that grants `skills: true` to `@prisma/orm-postgres`, `@tanstack/react-table` and `prisma`. `pnpm install` then links the skills those packages ship into `.claude/skills/` as `pnpm-*` symlinks to `node_modules`; the `.gitignore` pnpm writes there keeps the symlinks out of git, so only that file is committed (list the decisions with `pnpm permissions list`; `pnpm permissions --help`). The root links are the only copy of the Prisma skills (`apps/api` has none of its own), so `prisma skills sync` reporting them as "not managed by this CLI" is expected.

## Agent skills

Configuration the engineering skills (to-tickets, triage, to-spec, domain-modeling, etc.) read. Edit the files under `docs/agents/` directly to change these.

### Issue tracker

Issues and specs live as markdown files under `.scratch/<feature>/` in this repo (local-markdown workflow, no external tracker). See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles, each label string equal to its name: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root, created lazily by domain-modeling. See `docs/agents/domain.md`.
