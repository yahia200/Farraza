# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Working agreement (read this first)

This is a learning project. The owner is building it to learn and grow, and wants to understand and own every decision. These rules override the default habit of quietly picking a sensible option and moving on.

1. **Don't decide silently.** When a task involves a real choice (a library, a pattern, an API shape, a schema change, file layout, error handling, any trade-off), state the options, which one you recommend, and why. Include a doc reference where one exists. For significant or hard-to-reverse decisions, or when there's no clear conventional answer, ask before implementing. If a choice simply follows an existing pattern in this repo, you don't need to discuss it, but say which pattern you followed.
2. **Back every tool and decision with docs.** Every library API, CLI command, or config option you use or introduce needs a reference the owner can read: a local path or URL from the table below, ideally narrowed to the specific page or section. Prefer the version-matched local docs. Name the exact doc path or URL **in the explanation itself** — not a vague "the docs say so" or "per the documentation" — so the owner can open it. If you couldn't find a reference and are going from memory, say so explicitly.
3. **Follow current conventions, not remembered ones.** The installed versions are newer than your training data, so your memory of an API is probably stale. Before using any library API, CLI flag, or config option, read its installed-version source: the `.d.ts` types or the bundled docs for the version in this repo's `node_modules` (see the table below), not what you remember. If you are recalling an API from memory without having opened its installed docs this session, say so and verify before relying on it. Follow the conventions the installed version recommends, heed deprecation notices, and if existing code here deviates from current convention, point it out instead of copying it.
4. **Explain every file change.** End each task with a list of every file you created, modified, or deleted, each with a one-line explanation of what changed and why.

## What this is

Farraza is a multi-tenant hiring-pipeline SaaS (a small ATS). Companies create jobs, build a versioned application form per job, publish a public apply page, and move applicants through a stage pipeline. It is a pnpm + Turborepo monorepo:

- `apps/api`: NestJS 12 REST API (ESM), Prisma 8 ORM on PostgreSQL. Most of the code lives here.
- `apps/web`: Next.js 16 frontend (App Router, Tailwind v4, shadcn `base-luma` on `@base-ui/react`). It has a landing page, sign-in/sign-up, onboarding, and a placeholder dashboard. See "Web architecture" below.
- `apps/e2e`: the Playwright suite that runs both apps for real (`pnpm e2e`). How to run it, write a test and explain a failure: the `e2e` skill.
- `packages/shared` (`@repo/shared`): Zod schemas and pure logic for form fields and answers, used by the API (and later by the web app).
- `packages/typescript-config`, `packages/eslint-config`: shared configs.

The root `README.md` and `apps/*/README.md` are unmodified starter boilerplate. Ignore `.turbo-clone-temp/`, a stray clone of the Turborepo source repo that isn't part of the project.

## Documentation references

Use the local docs first: they match the installed version. Paths are relative to the repo root; pnpm gives each workspace its own `node_modules`. Where a package ships only a README, its type definitions (`.d.ts`) in the same folder are the most accurate API reference. Bump the versions here when you upgrade.

| Tool | Version | Local (version-matched) | Online |
|---|---|---|---|
| Turborepo | 2.11.17 | `node_modules/turbo/docs/` (start at `README.md`). Read before changing `turbo.json`; see root `AGENTS.md`. | https://turborepo.dev/docs |
| pnpm | 12.30.1 (the `packageManager` in the root `package.json`) | `pnpm help` and `pnpm <command> --help` (authoritative) | https://pnpm.io |
| Next.js | 16.5.3 | `apps/web/node_modules/next/dist/docs/` (`01-app/` for the App Router). Read before writing web code; see `apps/web/AGENTS.md`. | https://nextjs.org/docs |
| NestJS (core, common, config, testing, CLI) | 12.7 (config 12.1, CLI 12.1) | READMEs only, so use the `.d.ts` files in `apps/api/node_modules/@nestjs/*` | https://docs.nestjs.com |
| `@nestjs/authentication`, `@nestjs/authorization` | 1.1.0 / 1.0.0 | Each `README.md` (quick start) plus its `.d.ts` files. These are young packages. | https://docs.nestjs.com/security/authentication, https://docs.nestjs.com/security/authorization |
| `@nestjs/mail` | 1.0.1 | `apps/api/node_modules/@nestjs/mail/README.md` (overview only), so use the `.d.ts` files in `apps/api/node_modules/@nestjs/mail/dist/` (module options: `interfaces/mail-module-options.interface.d.ts`); worked examples in `docs/nestjs/auth.md` ("Verify email addresses"). A young package. | https://docs.nestjs.com/application/mail |
| `@nestjs/throttler` | 6.8.0 | `apps/api/node_modules/@nestjs/throttler/README.md` (full guide) | https://github.com/nestjs/throttler |
| `@nestjs/bullmq`, `bullmq` (PostgreSQL backend), `pg` | 12.1.0 / 6.9.0 / 8.23.1 | `apps/api/node_modules/@nestjs/bullmq/dist/` (`bull.module.d.ts`, `decorators/processor.decorator.d.ts`, `hosts/worker-host.class.d.ts`); `apps/api/node_modules/bullmq/dist/esm/postgres/create-postgres-backend.d.ts` and `postgres-connection.d.ts` (the `migrate` option), `utils/create-backend.d.ts` (`setDefaultBackendFactory`). ADR-0007. | https://docs.nestjs.com/techniques/queues, https://docs.bullmq.io |
| Prisma ORM (`@prisma/orm-postgres`) | 8.0.1 | the skill in `.claude/skills/prisma-8/` (start at `SKILL.md`), `apps/api/prisma-8.md`, and the generated types in `apps/api/src/prisma/contract.d.ts` | https://github.com/prisma/orm |
| Prisma CLI (`prisma`) | 8.0.1 | `prisma <command> --help` (authoritative); `apps/api/node_modules/prisma/README.md` | https://github.com/prisma/prisma-cli/blob/main/docs/README.md |
| Nest Standard Schema validation | 12.7 | `apps/api/node_modules/@nestjs/common/pipes/standard-schema-validation.pipe.d.ts` | https://docs.nestjs.com/application/validation |
| React Hook Form, `@hookform/resolvers` | 7.94 / 7.0 | `.d.ts` in `apps/web/node_modules/react-hook-form` | https://react-hook-form.com, https://ui.shadcn.com/docs/forms/react-hook-form |
| Zod | 4.6.7 | `packages/shared/node_modules/zod/README.md`, or `apps/api/node_modules/zod/` (also a direct `apps/api` dependency, for the env schema and API-only query schemas); types in `v4/classic/schemas.d.ts` | https://zod.dev |
| TypeScript | 6.0.3 (`packages/shared`, `apps/api`, `apps/web`); 7.1.2 (root `package.json` devDependency only) | `lib.esnext.temporal.d.ts` and the other libs in `apps/api/node_modules/typescript/lib/` | https://www.typescriptlang.org/docs/ |
| `temporal-polyfill` (web only) | 1.0.9 | `apps/web/node_modules/temporal-polyfill/README.md`; loaded in `apps/web/instrumentation-client.ts` (decision: question-types ticket 01, Owner decisions) | https://github.com/fullcalendar/temporal-polyfill |
| Vitest | 5.1.2 | `.d.ts` in `apps/api/node_modules/vitest` | https://vitest.dev |
| Playwright (`@playwright/test`, `apps/e2e` only) | 1.66.1 | `pnpm exec playwright <command> --help` in `apps/e2e`; types in `node_modules/.pnpm/playwright@1.66.1/node_modules/playwright/types/test.d.ts` | https://playwright.dev/docs/intro |
| Mailpit (test mailbox, Docker image `axllent/mailpit`) | 1.35.1 | none; used by `apps/e2e/support/mail.ts` | https://mailpit.axllent.org/docs/api-v1/ |
| oxlint | 1.99.0 | `apps/api/node_modules/oxlint/README.md` | https://oxc.rs/docs/guide/usage/linter |
| ESLint | 9.39.5 (web); 10.17.0 (`packages/eslint-config`) | — | https://eslint.org |
| Tailwind CSS | 4.3.5 | — | https://tailwindcss.com/docs |
| Base UI (`@base-ui/react`) | 1.10.0 | `apps/web/node_modules/@base-ui/react/docs/` | https://base-ui.com |
| Animate UI (`@animate-ui/react`: the `components/ui/` files, `Tilt`, the copy button) | 2.5.2 | `apps/web/node_modules/@animate-ui/react/README.md`; each primitive's props in `dist/primitives/**/index.d.ts` and its behaviour in the sibling `index.js` (the copy button: `dist/primitives/buttons/copy/`) | https://animate-ui.com/docs |
| `react-day-picker` (behind shadcn `calendar`, used by `components/date-picker.tsx`) | 10.0.3 | `apps/web/node_modules/react-day-picker/README.md`; props in `dist/esm/types/props.d.ts` | https://daypicker.dev, https://ui.shadcn.com/docs/components/base/date-picker |
| docx-preview | 0.4.1 | `apps/web/node_modules/docx-preview/README.md` (API and options), `dist/docx-preview.d.ts`, readable source `dist/docx-preview.mjs` | https://github.com/VolodymyrBaydalka/docxjs |
| shadcn | 4.21.3 | `apps/web/node_modules/shadcn/README.md` | https://ui.shadcn.com/docs |
| Hairline kernel (`@lucasmarkes/hairline` core, vendored) | skill copy, sha256 `3a19aa26…` | `apps/web/components/landing/hairline/kernel.js` (the index comment at the top lists every call); the hairline-create skill's `rules.md` and `look.md` | https://lucasmarkes.com/lab/hairline, https://www.npmjs.com/package/@lucasmarkes/hairline |
| Motion (`motion`, formerly Framer Motion) | 15.0.3 | `apps/web/node_modules/motion/README.md` (import from `motion/react`); `motion/react` re-exports `framer-motion`, so the hook types (`useScroll`, `useTransform`, `useReducedMotion`) are in `node_modules/.pnpm/framer-motion@15.0.3*/node_modules/framer-motion/dist/index.d.ts` and the scroll `offset` types in its `dist/dom.d.ts` | https://motion.dev/docs/react |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | 3.1195.0 / 3.1195.0 | `apps/api/node_modules/@aws-sdk/client-s3/README.md` and `dist-types/` (commands in `dist-types/commands/`, request shapes in `dist-types/models/models_0.d.ts`); `apps/api/node_modules/@aws-sdk/s3-request-presigner/README.md` and `dist-types/index.d.ts` | https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/ |
| Ollama `/api/embed` (Layer 3 embedder, dev model `qwen3-embedding:0.6b`; no library, plain `fetch` in `apps/api/src/embedding/ollama-embedder.ts`) | server API (no package) | `.scratch/candidate-matching/layer3-embeddings-notes.md` (measured behaviour of this model); ADR `docs/adr/0008-*.md` | https://docs.ollama.com/api/embed, https://docs.ollama.com/capabilities/embeddings |
| `file-type` | 22.4.0 | `apps/api/node_modules/file-type/readme.md`, `apps/api/node_modules/file-type/source/index.d.ts` | https://github.com/sindresorhus/file-type |
| `browser-image-compression` | 2.0.2 | `apps/web/node_modules/browser-image-compression/README.md`, `apps/web/node_modules/browser-image-compression/dist/browser-image-compression.d.ts` | https://github.com/Donaldcwl/browser-image-compression#readme |
| `unpdf` | 3.1.0 | `apps/web/node_modules/unpdf/README.md` (API and "Process Untrusted PDFs"), `dist/index.d.mts` | https://github.com/unjs/unpdf |
| `mammoth` | 1.13.1 | `apps/web/node_modules/mammoth/README.md` (`mammoth.extractRawText`, browser input `{ arrayBuffer }`), `lib/index.d.ts` | https://github.com/mwilliamson/mammoth.js |

Prisma 8 differs most from older knowledge: there is no `PrismaClient`, no `prisma generate`, and no `schema.prisma`. See the "Database" section below.

## Commands

Run from the repo root unless noted. Node >= 26, pnpm 12.

```bash
docker compose up -d                 # Postgres 17 on :5432 (user/pass/db: hiring) + RustFS S3 on :9000 with the dev bucket and its CORS rules (docker/rustfs-cors.json) and the public logo bucket with its read-only policy (docker/rustfs-public-policy.json); re-apply both with `docker compose up createbuckets`
pnpm dev                             # all apps (builds @repo/shared first via ^build)
pnpm --filter api dev                # API only, watch mode
pnpm --filter web dev                # web only, http://localhost:3000
pnpm check                           # after every change: lint, types and unit tests of every package, on a fresh build of @repo/shared (add --continue to see every failure)
pnpm e2e                             # end-to-end tests of both apps on databases and buckets of their own; needs Docker and no `pnpm dev`. Use the `e2e` skill
pnpm build | pnpm lint | pnpm check-types
pnpm format                          # prettier over the whole repo
```

`apps/api/.env` needs `PORT`, `DATABASE_URL`, `APP_URL` (the web app's URL: CORS origin, session and CSRF `trustedOrigins`, and the base of the Google callback), `INTERNAL_API_SECRET`, the object-storage vars `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, the public logo bucket's `S3_PUBLIC_BUCKET` and `S3_PUBLIC_URL` (the address its objects are served from, locally `http://localhost:9000/<bucket>`; `https://` in production; ADR-0009), and `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (an OAuth client of type "Web application" whose redirect URI is `${APP_URL}/auth/oidc/google/callback`, on the web origin: see ADR-0003). Optional: `S3_FORCE_PATH_STYLE` (`true`/`false`), `QUEUE_DATABASE_URL` (the Postgres the background queue connects to; unset means `DATABASE_URL`. BullMQ sends a `search_path` startup option that a pooled endpoint refuses, so behind Neon's pooler it must be the direct, unpooled string; ADR-0007), `SMTP_URL` (required when `NODE_ENV=production`, where the API refuses to boot without it; in development and tests, leaving it unset prints emails to the API log) and `MAIL_FROM` (defaults to `Farraza <accounts@farraza.app>`). Also optional, and only together: `EMBEDDING_BASE_URL` (an http(s) origin, e.g. `http://localhost:11434` for local Ollama) and `EMBEDDING_MODEL` (e.g. `qwen3-embedding:0.6b`); both unset means Layer 3 (embedding match) is off and the API still boots, in production too, while setting only one stops the boot (ADR-0008). The API validates its environment at boot against `apps/api/src/config/env.schema.ts` and refuses to start with a list of what is missing or malformed; add new variables there. `apps/web/.env.local` needs `API_URL` and the same `INTERNAL_API_SECRET` (a long random string, different per environment). Turborepo runs in strict env mode, so any variable the web build reads must also be listed in the `build.env` array in `turbo.json` (currently `API_URL`, `INTERNAL_API_SECRET`); otherwise Vercel warns and the build may not see it (docs: `node_modules/turbo/docs/crafting-your-repository/using-environment-variables.mdx`). Likewise, a build output folder other than `.next/` must be in `build.outputs` (`dist/**` covers `@repo/shared`), or a turbo cache hit restores nothing. All API routes are under the `/api` prefix.

The API imports `@repo/shared` from its built `dist/`. After changing `packages/shared`, rebuild it (`pnpm --filter @repo/shared build`) or keep `pnpm dev` running, which watches it.

Unit tests use Vitest. API tests match `**/*.spec.ts` and sit next to the code they cover. Shared tests match `*.test.ts`. End-to-end tests use Playwright and are in `apps/e2e/tests/`; the web app has no other tests. Which kind a change needs: "Which test a change needs" in `.claude/rules/api.md` and `.claude/rules/web.md`.

```bash
pnpm --filter @repo/shared test
pnpm --filter @repo/shared exec vitest run src/answers.test.ts        # single file
pnpm --filter api test
pnpm --filter api exec vitest run src/path/to/file.spec.ts -t "name"  # single test
```

API specs test a service through its public methods, with the real service and real authorization policies wired to a hand-written in-memory fake of the repository (`src/jobs/jobs.service.spec.ts` is the pattern to copy). They need no database: `vitest.config.ts` sets a dummy `DATABASE_URL` so importing a service doesn't build a client against the real one. `packages/shared` has the pure-logic test suite.

Linting: the API and the end-to-end tests use **oxlint** (`apps/api/oxlint.json`, `apps/e2e/.oxlintrc.json`) and the web app uses ESLint. API Prettier config: single quotes, trailing commas.

## Database (Prisma 8)

- The schema is `apps/api/src/prisma/contract.prisma`. After editing it, run `pnpm --filter api exec prisma contract emit` to regenerate `contract.json` and `contract.d.ts` next to it. Commit both.
- Apply schema changes to the dev DB with `pnpm --filter api exec prisma db update`. Run `prisma db --help` and `prisma migration --help` for verify/migrate/plan. Past schema commits also included new files under `apps/api/migrations/snapshots/` and `migrations/app/refs/db.json`.
- `src/prisma/db.ts` builds the client. `PrismaService` (global module) exposes it as `this.prisma.db`.
- Query style: `db.orm.public.Job.where({ companyId, slug }).include('stages').first()`, plus `.all()`, `.create()`, `.createAll()`, `.updateFirst()` / `.deleteFirst()` (return the row or `null`), `.updateAndCount()`, `.deleteAndCount()`, `.upsert({ create, update, conflictOn: ['field'] })`, `.orderBy((j) => j.createdAt.desc())`, and lambda predicates like `.where((v) => v.publishedAt.isNotNull())`.
- Transactions: `this.prisma.db.transaction(async (tx) => { await tx.orm.public.X.create(...) })`.
- Tables and columns are snake_case in Postgres and mapped to camelCase via `@map`/`@@map`.

`docs/db-schema.md` documents the applied schema table by table. It covers the JSONB shapes, which event writes what, the rules the services must enforce (§7), and the planned tables and constraints (§8). **`contract.prisma` and the Zod schemas in `packages/shared` are the source of truth.** When you change the contract, update that doc too. Contract enums become `text` columns with a CHECK, not Postgres enum types, and some `*_id` columns deliberately have no FK. The doc lists which ones.

## App-specific rules

Detailed architecture notes are split into path-scoped rules that load only when you open files in that area (so they don't cost context in every session):

- **`apps/web` (Next.js 16):** `.claude/rules/web.md` — backend-for-frontend, DAL, route groups, form builder, public apply page, Base UI gotchas.
- **`apps/api` (NestJS 12) and `packages/shared`:** `.claude/rules/api.md` — per-feature layering, auth/tenancy/authorization, concurrency conventions, domain flow, shared schemas.

If you're reasoning about cross-cutting work before touching files, open the relevant rule yourself.

## Conventions

- **Commit messages** follow Conventional Commits: `<type>(<scope>): <subject>`.
  - Type is one of `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `build`.
  - Scope is the app or feature touched: `jobs`, `auth`, `forms`, `applications`, `pipeline`, `companies`, `web`, `api`, `shared`, `db`, `storage`, `deps`, `e2e`. Examples: `feat(jobs): add status filter`, `fix(auth): relay session cookie on sign-out`.
  - One logical change per commit; keep the subject in the imperative and under ~72 chars.
- **Branches.** `main` is production and `staging` is where finished work lands first. Start branches from `staging`, merge them into `staging`, and release by merging `staging` into `main`. See `docs/branching.md`.
- **Worktrees per session.** Each parallel desktop session runs in its own git worktree under `.claude/worktrees/` on its own branch, so sessions don't collide. A worktree is a fresh checkout: `.worktreeinclude` copies the `.env` files in automatically, but you must run `pnpm install` in a new worktree before `pnpm dev` works. Two sessions can't both bind ports 3000/3001, so only run dev servers in one at a time.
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
