---
description: Prisma 8 commands, query style and schema changes
paths:
  - "apps/api/src/prisma/**"
  - "apps/api/src/**/*.repository.ts"
  - "apps/api/src/**/*.repository.spec.ts"
  - "apps/api/migrations/**"
  - "docs/db-schema.md"
---

# Database (Prisma 8)

- The schema is `apps/api/src/prisma/contract.prisma`. After editing it, run `pnpm --filter api exec prisma contract emit` to regenerate `contract.json` and `contract.d.ts` next to it. Commit both.
- Apply schema changes to the dev DB with `pnpm --filter api exec prisma db update`. Run `prisma db --help` and `prisma migration --help` for verify/migrate/plan. Past schema commits also included new files under `apps/api/migrations/snapshots/` and `migrations/app/refs/db.json`.
- `src/prisma/db.ts` builds the client. `PrismaService` (global module) exposes it as `this.prisma.db`.
- Query style: `db.orm.public.Job.where({ companyId, slug }).include('stages').first()`, plus `.all()`, `.create()`, `.createAll()`, `.updateFirst()` / `.deleteFirst()` (return the row or `null`), `.updateAndCount()`, `.deleteAndCount()`, `.upsert({ create, update, conflictOn: ['field'] })`, `.orderBy((j) => j.createdAt.desc())`, and lambda predicates like `.where((v) => v.publishedAt.isNotNull())`.
- Transactions: `this.prisma.db.transaction(async (tx) => { await tx.orm.public.X.create(...) })`.
- Tables and columns are snake_case in Postgres and mapped to camelCase via `@map`/`@@map`.

`docs/db-schema.md` documents the applied schema table by table. It covers the JSONB shapes, which event writes what, the rules the services must enforce (§7), and the planned tables and constraints (§8). **`contract.prisma` and the Zod schemas in `packages/shared` are the source of truth.** When you change the contract, update that doc too. Contract enums become `text` columns with a CHECK, not Postgres enum types, and some `*_id` columns deliberately have no FK. The doc lists which ones.
