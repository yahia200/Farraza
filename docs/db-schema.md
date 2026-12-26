# Hiring Pipeline SaaS: Database Schema

**Source of truth:** [`apps/api/src/prisma/contract.prisma`](../apps/api/src/prisma/contract.prisma). This document describes that contract as it is applied to PostgreSQL (from the emitted `contract.json`). If the two disagree, the contract wins: update this file. JSONB shapes are defined by the Zod schemas in [`packages/shared/src`](../packages/shared/src).

Target: PostgreSQL 15 or newer.

Sections 1–7 describe what is built. Section 8 lists designed tables and constraints that are not built yet.

## Where each section is

| Sections | What | File |
|---|---|---|
| §3.1, §3.2, §3.3, §3.4, §3.13, §3.14, §3.15, §3.17, §3.18, §3.19, §3.20, §3.21 | `users`, `sessions`, `companies`, `memberships`, sign-in tables | [`docs/db-schema/accounts.md`](db-schema/accounts.md) |
| §3.5, §3.6, §3.7, §3.23, §4.1, §4.5 | `jobs`, `form_versions`, `stages`, Requirements, the JSON of a form | [`docs/db-schema/jobs-and-forms.md`](db-schema/jobs-and-forms.md) |
| §3.8, §3.9, §3.10, §3.11, §3.12, §3.16, §3.22, §3.24, §3.28, §4.2, §4.2a, §4.3, §4.4, §4.6 | `candidates`, `applications`, events, notes, files, ratings, CV texts, Requirement results, views, and their JSON | [`docs/db-schema/applications.md`](db-schema/applications.md) |
| §3.25, §3.26, §3.27, §4.7 | `requirement_embeddings`, `cv_chunk_embeddings`, `application_match_scores` and its JSON | [`docs/db-schema/match-scores.md`](db-schema/match-scores.md) |
| §7 | what the services must enforce | [`docs/db-schema/rules.md`](db-schema/rules.md) |
| §8, §8.1, §8.2, §8.3 | planned tables, constraints and features | [`docs/db-schema/planned.md`](db-schema/planned.md) |
| §9 | buckets, keys, upload flow, logos | [`docs/db-schema/object-storage.md`](db-schema/object-storage.md) |

## 1. Conventions

- **Naming:** tables and columns are snake_case in Postgres. In `contract.prisma`, models are PascalCase and fields camelCase, mapped with `@@map` / `@map`. Each table below gives its model name, and each column gives its contract field name.
- **Primary keys:** `id uuid DEFAULT gen_random_uuid()` on every table except `sessions`, `email_tokens`, `oidc_states`, `refresh_tokens`, `revoked_refresh_families`, `mfa_totp` and `mfa_recovery_codes`, whose keys come from the auth library or are the user's id. `gen_random_uuid()` is built into PostgreSQL 13+, so no extension is needed.
- **Timestamps:** `timestamptz` (`TimestamptzJsDate` in the contract). `created_at` defaults to `now()`. `updated_at` is `NOT NULL` with **no database default**: the contract declares it as `TimestamptzJsDate @onCreate(now()) @onUpdate(now())`, and the Prisma ORM sets it on every create and update. Any write that bypasses the ORM must set it too.
- **Enums are text plus a CHECK.** Contract `enum`s become `text` columns with a `CHECK (col IN (...))` constraint, not Postgres enum types. The contract uses PascalCase member names (for example `Draft = "draft"`), but only the lowercase string values are stored.
- **Emails:** plain `text`, not `citext`. The application normalizes them before writing (trim, Unicode NFC, lowercase), and `CHECK (email = lower(email))` backs this up, which makes uniqueness case-insensitive.
- **Slugs:** plain `text` with a regex CHECK that only allows lowercase letters, digits, and hyphens.
- **Tenant column:** every company-owned table has `company_id`. The application copies it from the parent row on insert and filters by it on every query. It is not always a foreign key: see `application_events`, `notes` and `ratings`.
- **Blocking deletes:** `applications` references `jobs`, `form_versions`, and `stages` with `ON DELETE NO ACTION`, which is `onDelete: NoAction` in the contract and the Postgres default. `NO ACTION` is checked at the end of the statement, so deleting a whole company still cascades cleanly. `RESTRICT` would be checked immediately and could make that cascade fail.
- **Constraint and index names:** Prisma appends a hash to the names it generates (for example `form_versions_one_draft_5c11b249`). This document uses the names without the hash.

## 2. Enums

| Contract enum | Used by | Values |
|---|---|---|
| `MemberRole` | `memberships.role` | `owner`, `admin`, `recruiter`, `interviewer` |
| `JobStatus` | `jobs.status` | `draft`, `open`, `closed` |
| `StageKind` | `stages.kind` | `normal`, `hired`, `rejected` |
| `PublicLabel` | `stages.public_label` | `received`, `in_review`, `interview`, `offer`, `closed` |
| `ApplicationStatus` | `applications.status` | `active`, `rejected`, `hired`, `withdrawn` |
| `ApplicationEventType` | `application_events.type` | `applied`, `auto_rejected`, `stage_changed`, `rejected`, `hired`, `withdrawn`, `note_added`, `rated`, `flagged` |
| `CvMode` | `form_versions.cv_mode` | `off`, `optional`, `required` |
| `FilePurpose` | `files.purpose` | `cv`, `answer` |
| `FileStatus` | `files.status` | `pending`, `uploaded` |
| `CvTextStatus` | `cv_texts.status` | `readable`, `unreadable`, `failed` |
| `MatchScoreStatus` | `application_match_scores.status` | `pending`, `scored`, `not_scored` |
| `MatchScoreReason` | `application_match_scores.reason` | `cv_unreadable`, `embedder_failed`, `model_changed` |
| `SessionMfa` | `sessions.mfa` | `pending`, `verified` |
| `EmailTokenPurpose` | `email_tokens.purpose` | `email-verification`, `password-reset` (hyphenated: these are the auth library's `EmailTokenPurpose` values) |

No code writes `withdrawn` yet, either as a status or as an event type.

## 4. JSONB shapes

The database does not validate these. The application does, using the Zod schemas and parsers in `packages/shared` (`@repo/shared`).

## 5. Relationships

These are the relations declared in `contract.prisma`. Columns marked "no FK" above are not relations.

- A `company` has many `memberships`, `jobs`, `stages`, `form_versions`, `candidates`, `applications`, `files`, and `cv_texts`, and `application_requirement_results`, `requirement_embeddings`, `cv_chunk_embeddings` and `application_match_scores`.
- A `user` has many `memberships`, `sessions`, `identities`, `email_tokens`, `refresh_tokens`, one `mfa_totp`, and many `mfa_recovery_codes` and `mfa_failures`, and is referenced by `jobs.created_by`, `notes.author_id`, `ratings.user_id` and `oidc_states.link_user_id`.
- A `job` has many `form_versions`, `stages`, `applications`, `files`, `cv_texts`, `job_requirement_versions`, `application_requirement_results`, `requirement_embeddings`, `cv_chunk_embeddings` and `application_match_scores`.
- A `candidate` has many `applications`.
- A `membership` has many `application_views`, and so does an `application`.
- An `application` belongs to one `job`, one `candidate`, one `form_version`, and one `stage`, and has many `application_events`, `notes`, `ratings`, and `files`, and at most one `application_requirement_results` and one `application_match_scores`, and many `cv_chunk_embeddings`.

### The external `bullmq` schema

Besides `public`, the database holds a `bullmq` schema (15 tables: `job`, `event`, `scheduler`, `meta`, `migration` and others) that BullMQ's PostgreSQL backend creates and migrates itself at API boot (`migrate: true` in `recheck/recheck.module.ts`; ADR-0007). It is not in `contract.prisma` and must not be: Prisma only inspects the schemas the contract names. Checked on a fresh database: `prisma db update` and `prisma db verify`, including `--strict`, run clean with the schema present and leave it untouched.

## 6. Changing the schema

Don't write DDL by hand. Edit `apps/api/src/prisma/contract.prisma`, then:

```bash
pnpm --filter api exec prisma contract emit   # regenerate contract.json / contract.d.ts
pnpm --filter api exec prisma db update       # bring the dev database in line with the contract
```

Prisma works out table creation order and constraint names from the contract. Commit the regenerated `contract.json` and `contract.d.ts`, plus any new files under `apps/api/migrations/`, then update this document.
