# Hiring Pipeline SaaS: Database Schema

**Source of truth:** [`apps/api/src/prisma/contract.prisma`](../apps/api/src/prisma/contract.prisma). This document describes that contract as it is applied to PostgreSQL (from the emitted `contract.json`). If the two disagree, the contract wins: update this file. JSONB shapes are defined by the Zod schemas in [`packages/shared/src`](../packages/shared/src).

Target: PostgreSQL 15 or newer.

Sections 1–7 describe what is built. Section 8 lists designed tables and constraints that are not built yet.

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

## 3. Tables

### 3.1 `users` (model `User`)
Company-side people (recruiters, admins). Candidates are not stored here.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `email` | `email` | `text` | NOT NULL, UNIQUE |
| `email_verified` | `emailVerified` | `boolean` | NOT NULL, DEFAULT `false` |
| `password_hash` | `passwordHash` | `text` | NULL (no password set) |
| `name` | `name` | `text` | NOT NULL |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- CHECK `users_email_lowercase`: `email = lower(email)`

### 3.2 `sessions` (model `Session`)
Server-side sessions for `users`, persisted by `PrismaSessionStore` for `@nestjs/authentication`. The session cookie carries the id. Lifetimes are configured in `app.module.ts`: 14 days absolute, 3 days idle.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `text` | PK (generated by the auth library) |
| `user_id` | `userId` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL (no default) |
| `expires_at` | `expiresAt` | `timestamptz` | NOT NULL |
| `last_active_at` | `lastActiveAt` | `timestamptz` | NOT NULL |
| `mfa` | `mfa` | `text` (`SessionMfa`) | NULL |
| `metadata` | `metadata` | `jsonb` | NULL |

- INDEX (`user_id`)
- INDEX (`expires_at`)
- Expired rows are deleted whenever a new session is created. There is no separate cleanup job.

### 3.3 `companies` (model `Company`)
The tenant.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `name` | `name` | `text` | NOT NULL |
| `slug` | `slug` | `text` | NOT NULL, UNIQUE |
| `logo_url` | `logoUrl` | `text` | NULL (a pasted link: an `https://` URL of at most 2,048 characters, checked in the application) |
| `logo_uploaded_at` | `logoUploadedAt` | `timestamptz` | NULL (set while the logo is an uploaded image, §9) |
| `brand_color` | `brandColor` | `text` | NULL |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- CHECK `companies_slug_format`: `slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'`
- CHECK `companies_brand_color_format`: `brand_color ~ '^#[0-9a-fA-F]{6}$'`
- CHECK `companies_logo_one_source`: `logo_url IS NULL OR logo_uploaded_at IS NULL`. A company has one logo: a link or an upload, whichever was saved last.
- An upload has no `files` row (those need a Job). Its object key comes from the company id, and the address in API responses (`logoUrl`) is built from it on read, so no bucket address is stored.

### 3.4 `memberships` (model `Membership`)
Links a user to a company with a role.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `user_id` | `userId` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `role` | `role` | `text` (`MemberRole`) | NOT NULL |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `applications_seen_before` | `applicationsSeenBefore` | `timestamptz` | NOT NULL, DEFAULT `now()`: every Application submitted up to this moment counts as seen by this Member (§7, "Unseen"). Starts at the join date, because no insert sets either column. Memberships that already existed when the column was added got the time of that schema change |

- UNIQUE (`user_id`, `company_id`)
- INDEX (`company_id`), INDEX (`user_id`)

### 3.5 `jobs` (model `Job`)

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `title` | `title` | `text` | NOT NULL |
| `slug` | `slug` | `text` | NOT NULL |
| `description` | `description` | `text` | NULL |
| `status` | `status` | `text` (`JobStatus`) | NOT NULL, DEFAULT `'draft'` |
| `created_by` | `createdById` | `uuid` | NULL, FK → `users.id` ON DELETE SET NULL |
| `opened_at` | `openedAt` | `timestamptz` | NULL |
| `closed_at` | `closedAt` | `timestamptz` | NULL |
| `last_application_at` | `lastApplicationAt` | `timestamptz` | NULL |
| `highlighted_question_keys` | `highlightedQuestionKeys` | `jsonb` | NOT NULL, DEFAULT `'[]'`, **no FK** (a JSON array of Question keys) |
| `rating_criteria` | `ratingCriteria` | `jsonb` | NOT NULL, DEFAULT `'[]'`, **no FK** (a JSON array of rating Criterion keys) |
| `screening_rules` | `screeningRules` | `jsonb` | NOT NULL, DEFAULT `'[]'`, **no FK** (a JSON array of Screening rules) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- UNIQUE (`company_id`, `slug`). The public apply URL is `/{company.slug}/{job.slug}`. Company slugs never take a name in `RESERVED_COMPANY_SLUGS` (`packages/shared/src/companies.ts`), because the web app's own top-level routes (and its fixed segments under `/dashboard`, such as `/dashboard/settings`) would hide those pages.
- INDEX (`company_id`), INDEX (`company_id`, `status`), INDEX (`created_by`)
- CHECK `jobs_slug_format`: `slug ~ '^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$'`
- `last_application_at` is when an Application was last submitted to the Job, whatever its status, so the company overview can find quiet and recent Jobs without reading `applications`. It is written only at submit and only when the stored value is NULL or more than 12 hours old (§7), so it can lag the newest Application by up to 12 hours. NULL with no Application. A database that had Applications before the column needs `apps/api/scripts/backfill-last-application-at.sql` run once.
- CHECK `jobs_highlighted_question_keys_array`: `jsonb_typeof(highlighted_question_keys) = 'array'`
- `highlighted_question_keys` holds the Job's **Highlighted questions** (`GLOSSARY.md`): up to three Question keys (UUIDs, no repeats; `highlightedQuestionKeysSchema` in `packages/shared/src/highlights.ts`) whose answers the candidate list shows. It lives on the job, not on `form_versions`, because published versions are immutable (§3.6). Jobs that existed before the column read as `[]`. It is written only by `PUT /api/companies/:companySlug/jobs/:jobSlug/highlighted-questions`, which replaces the whole list. Stored order carries no meaning: readers show the Questions in form order.
- CHECK `jobs_rating_criteria_array`: `jsonb_typeof(rating_criteria) = 'array'`
- CHECK `jobs_screening_rules_array`: `jsonb_typeof(screening_rules) = 'array'`
- `rating_criteria` holds the Job's rating **Criteria** (`GLOSSARY.md`): up to five keys (no repeats) from the fixed, append-only catalog `RATING_CRITERIA` in `packages/shared/src/rating-criteria.ts` (`ratingCriteriaKeysSchema`), in the order they were sent (the web picker always sends catalog order; the API stores what it is given). Raters may score each one from 1 to 5 besides the overall. Unlike `highlighted_question_keys` it needs no form, so it can be saved on a draft, open or closed Job. Jobs that existed before the column read as `[]` (rated on the overall alone). It is written only by `PUT /api/companies/:companySlug/jobs/:jobSlug/rating-criteria`, which replaces the whole list. Dropping a Criterion never touches Ratings already given (§7).
- `screening_rules` holds the Job's **Screening rules** (`GLOSSARY.md`, ADR-0005, `.scratch/screening-rules/spec.md`): up to `SCREENING_RULES_LIMIT` (20) objects `{ id, questionKey, outcome: 'reject' | 'flag', condition }` (`screeningRuleSchema` in `packages/shared/src/screening-rules.ts`), each about one top-level question of the form. Saved on a draft, open or closed Job. It is written only by `PUT /api/companies/:companySlug/jobs/:jobSlug/screening-rules`, which replaces the whole list after `parseScreeningRules` accepted every rule against the Job's latest published form; a Job with no published form accepts only `[]`. Existing jobs read as `[]`. Publishing a form that would leave a rule pointing at nothing is refused (§7), so a stored rule should match the latest published form; the evaluator still skips one that does not (a rule saved against an older version, or a hand-edited row).
- There is no pointer to the published form. A job's published form is its `form_versions` row with the highest `version` where `published_at IS NOT NULL`. The application refuses to open a job that has no published version.

### 3.6 `form_versions` (model `FormVersion`)
One row per version of a job's application form. A published version is never edited; changes go into a new draft.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `version` | `version` | `integer` | NOT NULL |
| `fields` | `fields` | `jsonb` | NOT NULL, DEFAULT `'[]'` (shape in §4.1) |
| `cv_mode` | `cvMode` | `text` (`CvMode`) | NOT NULL, DEFAULT `'off'` |
| `published_at` | `publishedAt` | `timestamptz` | NULL (NULL means draft) |
| `created_by` | `createdById` | `uuid` | NULL, **no FK** |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- UNIQUE (`job_id`, `version`)
- UNIQUE INDEX `form_versions_one_draft` (`job_id`) WHERE `published_at IS NULL`: at most one draft per job
- INDEX (`job_id`): covers the foreign key, which the partial index above cannot
- INDEX (`company_id`)
- CHECK `form_versions_version_positive`: `version > 0`
- A new draft gets `version` = latest published version + 1. Immutability after publishing is enforced in the application.
- `cv_mode` says whether the form asks for a CV (ADR-0002): `off`, `optional` or `required`. The CV is not an entry in `fields` and never appears in `applications.answers`; it is a `files` row with `purpose = 'cv'`. The column defaults to `off`, so versions that existed before it keep asking for no CV. The form builder starts a brand-new job's first draft at `optional` (`DEFAULT_CV_MODE` in `packages/shared/src/cv-mode.ts`), and every save sends the mode explicitly. Because published versions are immutable, changing the mode after publishing creates a new version like any other edit.

### 3.7 `stages` (model `Stage`)
Pipeline stages, owned by a job. Created from a default set when the job is created.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `name` | `name` | `text` | NOT NULL (internal, never shown to candidates) |
| `position` | `position` | `integer` | NOT NULL |
| `kind` | `kind` | `text` (`StageKind`) | NOT NULL, DEFAULT `'normal'` |
| `public_label` | `publicLabel` | `text` (`PublicLabel`) | NOT NULL, DEFAULT `'in_review'` |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- UNIQUE (`job_id`, `position`) (not deferrable)
- UNIQUE (`job_id`, `name`)
- INDEX (`company_id`), INDEX (`job_id`)
- The database does not enforce one `hired` and one `rejected` stage per job. The default set guarantees it, and there is no stage-editing API yet.

Default stages (`DEFAULT_STAGES` in `apps/api/src/jobs/job.ts`):

| Position | Name | Kind | Public label |
|---|---|---|---|
| 0 | Applied | `normal` | `received` |
| 1 | Screening | `normal` | `in_review` |
| 2 | Interview | `normal` | `interview` |
| 3 | Offer | `normal` | `offer` |
| 4 | Hired | `hired` | `closed` |
| 5 | Rejected | `rejected` | `closed` |

### 3.8 `candidates` (model `Candidate`)
A company's own record of a person: what was submitted to that company. It is written by the public apply form, which upserts on (`company_id`, `email`) and overwrites `name` and `phone` with the latest submission.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `email` | `email` | `text` | NOT NULL |
| `name` | `name` | `text` | NOT NULL |
| `phone` | `phone` | `text` | NOT NULL, E.164 (`+201001234567`); see CHECK below |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- UNIQUE (`company_id`, `email`)
- INDEX (`company_id`)
- CHECK `candidates_email_lowercase`: `email = lower(email)`
- CHECK `candidates_phone_format`: `phone ~ '^[+][1-9][0-9]{6,14}$'` (E.164). The app normalises numbers with `phoneSchema` (`packages/shared/src/phone.ts`, libphonenumber-js; numbers without a country code are read as Egyptian).

### 3.9 `applications` (model `Application`)

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE NO ACTION |
| `candidate_id` | `candidateId` | `uuid` | NOT NULL, FK → `candidates.id` ON DELETE CASCADE |
| `email` | `email` | `text` | NOT NULL, lowercase: the email this application was submitted with |
| `phone` | `phone` | `text` | NOT NULL, E.164: the phone this application was submitted with |
| `form_version_id` | `formVersionId` | `uuid` | NOT NULL, FK → `form_versions.id` ON DELETE NO ACTION |
| `stage_id` | `stageId` | `uuid` | NOT NULL, FK → `stages.id` ON DELETE NO ACTION |
| `status` | `status` | `text` (`ApplicationStatus`) | NOT NULL, DEFAULT `'active'` |
| `answers` | `answers` | `jsonb` | NOT NULL, DEFAULT `'{}'` (shape in §4.2) |
| `source` | `source` | `text` | NULL (for example a `utm_source` value, max 100 chars) |
| `flags` | `flags` | `jsonb` | NOT NULL, DEFAULT `'[]'`, **no FK** (the flag-outcome Screening rules that fired at submit; shape in §4.2a) |
| `screening_rejected` | `screeningRejected` | `boolean` | NOT NULL, DEFAULT `false` (still where a reject Screening rule put it; §7) |
| `rejection_notified_at` | `rejectionNotifiedAt` | `timestamptz` | NULL (meant to gate when candidates see a rejection; not set by any code yet) |
| `submitted_at` | `submittedAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- UNIQUE (`job_id`, `candidate_id`): one application per person per job.
- UNIQUE (`job_id`, `email`) and UNIQUE (`job_id`, `phone`): one application per job per email and per phone, so a second email can't get the same person (phone) a second application. Any of these returns 409 ("You've already applied for this job.").
- CHECK `applications_email_lowercase`: `email = lower(email)`; CHECK `applications_phone_format`: E.164, as on `candidates`; CHECK `applications_flags_array`: `jsonb_typeof(flags) = 'array'`.
- `email`/`phone` are copied from the submission, unlike `candidates`, which keeps only the latest; the pipeline views show these.
- INDEX (`job_id`, `stage_id`) for the pipeline board
- INDEX (`candidate_id`), INDEX (`job_id`), INDEX (`form_version_id`), INDEX (`stage_id`)
- INDEX `applications_unseen_idx` (`company_id`, `submitted_at`, `id`, `job_id`, `status`, `screening_rejected`): the overview's Unseen read (§7). It is scanned backwards for newest first, and every column the filter needs from this table is in it, so a count can skip rows without reading them. Leading with `company_id`, it is also the index of that foreign key (`index:` on the relation in `contract.prisma`), in place of a single-column one.
- `screening_rejected` is written `true` by the submit when a reject Screening rule fired, and `false` by every stage move. A database that had Applications before the column needs `apps/api/scripts/backfill-screening-rejected.sql` run once, after the API that writes the column is deployed (safe to run again).
- A job with applications cannot be deleted; close it instead. Deleting a candidate removes their applications, which is what a data-erasure request needs.

### 3.10 `application_events` (model `ApplicationEvent`)
Append-only history of everything that happens to an application. The application never updates or deletes these rows.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, **no FK** |
| `application_id` | `applicationId` | `uuid` | NOT NULL, FK → `applications.id` ON DELETE CASCADE |
| `type` | `type` | `text` (`ApplicationEventType`) | NOT NULL |
| `from_stage_id` | `fromStageId` | `uuid` | NULL, **no FK** |
| `to_stage_id` | `toStageId` | `uuid` | NULL, **no FK** |
| `actor_id` | `actorId` | `uuid` | NULL, **no FK** (NULL means the system) |
| `data` | `data` | `jsonb` | NOT NULL, DEFAULT `'{}'` (shape in §4.3) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- INDEX (`application_id`, `created_at`), INDEX (`application_id`)
- Stage names are copied into `data` so the history still reads correctly if a stage is later renamed or deleted. Because the stage and actor ids have no FKs, deleting a stage or user leaves them in place rather than nulling them.

### 3.11 `notes` (model `Note`)

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, **no FK** |
| `application_id` | `applicationId` | `uuid` | NOT NULL, FK → `applications.id` ON DELETE CASCADE |
| `author_id` | `authorId` | `uuid` | NULL, FK → `users.id` ON DELETE SET NULL |
| `body` | `body` | `text` | NOT NULL |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM |

- INDEX (`application_id`, `created_at`), INDEX (`application_id`), INDEX (`author_id`)
- CHECK `notes_body_not_blank`: `length(trim(body)) > 0`
- Adding a note also writes a `note_added` event in the same transaction.

### 3.12 `files` (model `File`)
An applicant's uploaded files: the CV, and the answers to file questions. A row is created before the upload starts, so it usually exists before the application does. Enums: `FilePurpose`, `FileStatus` (§2).

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `application_id` | `applicationId` | `uuid` | NULL, FK → `applications.id` ON DELETE CASCADE (set when the form is submitted) |
| `purpose` | `purpose` | `text` (`FilePurpose`) | NOT NULL |
| `field_key` | `fieldKey` | `uuid` | NULL (the file question's key) |
| `storage_key` | `storageKey` | `text` | NOT NULL, UNIQUE |
| `original_name` | `originalName` | `text` | NOT NULL |
| `mime_type` | `mimeType` | `text` | NOT NULL (the real type detected from the file's bytes, not the browser's claim. A pending row holds the type the browser declared; the attach at submit overwrites it with the sniffed one, so an `uploaded` row always has the detected type) |
| `size_bytes` | `sizeBytes` | `bigint` (`int8`, read as a JS `number`) | NOT NULL, CHECK `size_bytes > 0` |
| `duration_seconds` | `durationSeconds` | `integer` | NULL, CHECK `duration_seconds IS NULL OR duration_seconds > 0` (declared by the browser for video and audio, in whole seconds rounded up, and stored at create-upload after the check against the question's `maxDurationSeconds`; null for documents and images; the server does not re-measure it, the size cap is the hard limit) |
| `status` | `status` | `text` (`FileStatus`) | NOT NULL, DEFAULT `'pending'` |
| `uploaded_at` | `uploadedAt` | `timestamptz` | NULL |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- CHECK `files_field_key_matches_purpose`: `(purpose = 'answer') = (field_key IS NOT NULL)`
- UNIQUE INDEX `files_one_cv_per_application` (`application_id`) WHERE `purpose = 'cv'`: one CV per application
- INDEX (`application_id`), INDEX (`company_id`), INDEX (`job_id`), and INDEX (`status`, `created_at`) for cleaning up uploads that were never finished or never attached
- `size_bytes` uses the contract type `Int8Number`, so it is an `int8` column that the ORM reads as a plain `number` (file sizes are far below 2^53). Use `Int8` instead if a value could ever exceed that.
- Deleting a row does not delete the object in storage. The application must delete the object as well.
- Nothing parsing-specific is stored on this table. What was read from a CV lives in `cv_texts` (§3.22), which references the CV's row.

### 3.13 `identities` (model `Identity`)
A sign-in identity from an OIDC provider (Google) linked to a `users` row. Accounts are linked by (`provider`, `subject`), never by email: an email can change, a subject doesn't.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `user_id` | `userId` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `provider` | `provider` | `text` | NOT NULL (the provider's name in the auth options, e.g. `google`) |
| `subject` | `subject` | `text` | NOT NULL (the provider's stable account id, the ID token's `sub`) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`provider`, `subject`): one identity belongs to one user
- INDEX (`user_id`)

### 3.14 `email_tokens` (model `EmailToken`)
Email verification and password reset links, persisted by the auth library's `EmailTokenStore` (`@nestjs/authentication`). The token itself only exists in the email; the row is keyed by its hash. Enum: `EmailTokenPurpose` (§2).

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `text` | PK (SHA-256 of the token) |
| `purpose` | `purpose` | `text` (`EmailTokenPurpose`) | NOT NULL |
| `user_id` | `userId` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `email` | `email` | `text` | NOT NULL (the address the link was sent to, and the only one it works for) |
| `fingerprint` | `fingerprint` | `text` | NULL (password resets: SHA-256 of the password hash at send time, so any password change invalidates the link) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL (no default: set by the auth library) |
| `expires_at` | `expiresAt` | `timestamptz` | NOT NULL |

- INDEX (`user_id`, `purpose`) for deleting a user's outstanding links of one purpose; INDEX (`user_id`) (Prisma adds one for every FK); INDEX (`expires_at`) for pruning expired links on save

### 3.15 `oidc_states` (model `OidcState`)
OIDC logins in progress, persisted by the auth library's `OidcStateStore` and consumed once by the provider callback.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `state` | `state` | `text` | PK (the OAuth `state` parameter) |
| `provider` | `provider` | `text` | NOT NULL |
| `nonce` | `nonce` | `text` | NULL |
| `code_verifier` | `codeVerifier` | `text` | NOT NULL (PKCE) |
| `redirect_to` | `redirectTo` | `text` | NULL (where to send the browser after sign-in) |
| `link_user_id` | `linkUserId` | `uuid` | NULL, FK → `users.id` ON DELETE CASCADE (link flow: the signed-in user who started it) |
| `link_session_id` | `linkSessionId` | `text` | NULL, no FK (link flow: that user's session, re-checked on the callback) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL (no default: set by the auth library) |
| `expires_at` | `expiresAt` | `timestamptz` | NOT NULL |

- CHECK `oidc_states_link_complete`: `(link_user_id IS NULL) = (link_session_id IS NULL)`: a link flow has both, a sign-in has neither. The store maps the pair to the library's `link: { userId, sessionId }`.
- INDEX (`expires_at`) for pruning expired logins on save; INDEX (`link_user_id`) (Prisma adds one for every FK)

### 3.16 `ratings` (model `Rating`)
A Member's own Rating of an Application (`GLOSSARY.md`, "Rating"): one overall score and optional scores for the Job's Criteria. This is the **current** row; the history of changes is in `application_events` (`rated`, §4.3).

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK |
| `company_id` | `companyId` | `uuid` | NOT NULL, **no FK** (copied from the Application) |
| `application_id` | `applicationId` | `uuid` | NOT NULL, FK → `applications.id` ON DELETE CASCADE |
| `user_id` | `userId` | `uuid` | NULL, FK → `users.id` ON DELETE SET NULL (a Rating outlives its author; the detail payload then shows "Former member") |
| `overall` | `overall` | `smallint` (`Int2`) | NOT NULL, CHECK 1 to 5 |
| `criteria` | `criteria` | `jsonb` | NOT NULL, DEFAULT `'{}'`, CHECK it is an object (shape in §4.4) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, set by the ORM (also on the update branch of the upsert) |

- UNIQUE (`application_id`, `user_id`): one Rating per Member per Application, and the conflict target of the upsert. Postgres treats NULLs as distinct, so Ratings whose author is gone (`user_id` NULL) never clash. The contract declares **no** `@@index` on `ratings` (the spec's "An index on (application_id)" was not written as one). The two non-unique indexes the table has, `ratings_application_id_idx_e32e1f6e` on (`application_id`) and `ratings_user_id_idx_6c952402` on (`user_id`), are the ones `prisma contract emit` generates for every FK column (they are in `contract.json` under `ratings.indexes`, and `\d ratings` in the dev DB lists them). The `application_id` one duplicates the leading column of the UNIQUE's index, so the UNIQUE alone would serve the board's grouped read and the detail's read by Application; it is kept because the emit adds it and `prisma db update --dry-run` plans 0 operations with it. Nothing was changed to remove it.
- CHECK `ratings_overall_range`: `overall BETWEEN 1 AND 5` (shown as `overall >= 1 AND overall <= 5` by Postgres). CHECK `ratings_criteria_object`: `jsonb_typeof(criteria) = 'object'`.
- A save (`PUT .../applications/:applicationId/rating`) upserts this row and writes a `rated` event in the same transaction (`PipelineRepository.saveRating`). Ratings cannot be removed through the API.
- The Application detail (`GET .../applications/:applicationId`, `PipelineRepository.findDetail`) reads every Rating of the Application in one query joined to the author's name (`include('user')`, filtered by `company_id` and `application_id`, oldest `created_at` first, after the Application itself was found for the company and Job). A NULL `user_id` gives the name "Former member" in the service; the Rating still counts in the summary. `user_id` becomes NULL only when the **user row** is deleted (SET NULL); a Member who is merely removed from the company (`memberships` row deleted) keeps their `user_id` and so their real name on the Rating (checked in the browser pass). The payload (`ratings`, `ratingSummary`) is described in `.claude/rules/api.md` (Pipeline, "Detail payload"). No public route reads this table.

### 3.17 `refresh_tokens` (model `RefreshToken`)
Refresh tokens of the auth library's `RefreshTokenStore`, persisted by `PrismaRefreshTokenStore`. Each rotation of a token stays in the **family** of the original sign-in. Nothing issues refresh tokens yet (the `accessToken` option is not configured); the table is there for when that option is turned on: the library's production check then requires a store for them.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `text` | PK (SHA-256 of the token; the token itself is never stored) |
| `family_id` | `familyId` | `text` | NOT NULL |
| `user_id` | `userId` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL (no default: set by the auth library) |
| `expires_at` | `expiresAt` | `timestamptz` | NOT NULL |
| `family_expires_at` | `familyExpiresAt` | `timestamptz` | NOT NULL (the family cannot be extended past this, however often it rotates) |
| `used_at` | `usedAt` | `timestamptz` | NULL (set once, by the conditional update that detects reuse) |
| `claims` | `claims` | `jsonb` | NULL (claims fixed at sign-in, such as `amr`, carried by every token of the family) |

- INDEX (`family_id`), INDEX (`user_id`), INDEX (`family_expires_at`) for pruning on save.
- Saving a token deletes the tokens whose `family_expires_at` has passed. There is no row cap: refresh tokens are only minted for authenticated sign-ins.

### 3.18 `revoked_refresh_families` (model `RevokedRefreshFamily`)
Families whose tokens must all be refused. A separate table, not a column on `refresh_tokens`, because a revocation has to cover tokens saved **after** it (a refresh that lost the race to a reuse may still save its successor).

| Column | Field | Type | Constraints |
|---|---|---|---|
| `family_id` | `familyId` | `text` | PK, **no FK** |
| `expires_at` | `expiresAt` | `timestamptz` | NOT NULL (the family's `family_expires_at`; when the family has no stored token, `now() + 365 days` by the database clock, the only place the store uses it) |

- INDEX (`expires_at`) for pruning on save.

### 3.19 `mfa_totp` (model `MfaTotp`)
A user's authenticator app, persisted by `PrismaMfaStore` (the library's `MfaStore`). Nothing enrolls authenticators yet (the `mfa` option is not configured).

| Column | Field | Type | Constraints |
|---|---|---|---|
| `user_id` | `userId` | `uuid` | PK, FK → `users.id` ON DELETE CASCADE |
| `secret` | `secret` | `text` | NOT NULL (sealed by the library with the encryption key before it reaches the store) |
| `confirmed` | `confirmed` | `boolean` | NOT NULL (false until the user proved the authenticator works) |
| `pending_secret` | `pendingSecret` | `text` | NULL (a replacement staged by `enroll({ replace: true })`; `secret` stays active until it is confirmed) |
| `last_used_step` | `lastUsedStep` | `int4` | NULL (last accepted TOTP time step, for replay protection; a step is about 58.7 million, well inside int4) |

### 3.20 `mfa_recovery_codes` (model `MfaRecoveryCode`)
Hashes of a user's recovery codes. A code is spent by deleting its row.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `user_id` | `userId` | `uuid` | FK → `users.id` ON DELETE CASCADE |
| `hash` | `hash` | `text` | |

- PK (`user_id`, `hash`); INDEX (`user_id`) (Prisma adds one for every FK; it duplicates the PK's leading column, as `ratings.application_id` does).

### 3.21 `mfa_failures` (model `MfaFailure`)
Failed second-factor attempts, counted inside the lockout window.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `user_id` | `userId` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `at` | `at` | `timestamptz` | NOT NULL (the attempt's time from the library's clock) |

- INDEX (`user_id`, `at`) for counting a user's recent failures; INDEX (`at`) for the global prune; INDEX (`user_id`) (Prisma adds one for every FK).
- Recording a failure deletes every user's failures older than the window, so the table stays bounded even for users who never return.

### 3.22 `cv_texts` (model `CvText`)
The text the applicant's browser read from their CV, and what the server derived from it (ADR-0006, glossary **CV text**). One row per CV file, written in the Application's transaction. **Never read by any route**: no Member, detail, board, list or public payload carries `text` or `result`. Enum: `CvTextStatus` (§2).

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `file_id` | `fileId` | `uuid` | NOT NULL, UNIQUE, FK → `files.id` ON DELETE CASCADE (the CV's row) |
| `status` | `status` | `text` (`CvTextStatus`) | NOT NULL |
| `text` | `text` | `text` | NOT NULL (cut at `CV_TEXT_CAP`, 50,000 characters; empty for `failed`) |
| `result` | `result` | `jsonb` | NOT NULL, DEFAULT `'{}'` (`CvSuggestions` from `extractContactSuggestions`, shape in `packages/shared/src/cv-contacts.ts`) |
| `extractor_version` | `extractorVersion` | `integer` | NOT NULL (`CV_EXTRACTOR_VERSION` when `result` was computed) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`file_id`): one row per CV file. CHECK `cv_texts_result_object`: `jsonb_typeof(result) = 'object'`. The `status` CHECK comes from the enum, like every enum column.
- INDEX (`company_id`), INDEX (`job_id`) (Prisma adds one for every FK; `file_id` has the UNIQUE).
- Deleted with its CV file (and so with the Application, company or job that removes the file). There is no update: a row is written once.
- Only a CV file gets a row. A submit with a CV and no text sent writes a `failed` row with empty text, so "not read" differs from "no CV" (no row).

### 3.23 `job_requirement_versions` (model `JobRequirementVersion`)
One immutable version of a Job's **Requirements** (`GLOSSARY.md`, `.scratch/keyword-match/spec.md`). A save that changes the list inserts the next version; a save that changes nothing inserts nothing. Never updated or deleted by the application.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `version` | `version` | `integer` | NOT NULL |
| `requirements` | `requirements` | `jsonb` | NOT NULL, **no FK** (a JSON array of Requirements, shape in §4.5) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`job_id`, `version`): two saves racing for the same number cannot both win. INDEX (`company_id`), INDEX (`job_id`) (Prisma adds one for every FK).
- CHECK `job_requirement_versions_version_positive`: `version > 0`. CHECK `job_requirement_versions_requirements_array`: `jsonb_typeof(requirements) = 'array'`.
- A Job's current Requirements are its row with the highest `version` (there is no pointer on `jobs`); a Job with no row has none (the Job payload reads `requirements: []`, `requirementsVersion: 0`). `[]` is a valid version once a Job has had Requirements, so a manager can switch the layer off; saving `[]` on a Job that never had any writes nothing.
- Written only by `PUT /api/companies/:companySlug/jobs/:jobSlug/requirements` (`JobsService.saveRequirements`).
- **The Edit limit** (`GLOSSARY.md`): once the Job holds `REQUIREMENT_EDIT_LIMIT` (100, `@repo/shared`) or more `applications` rows of any status (a rejected one counts, so the number never goes down), that `PUT` is refused with a 409 before anything is read or written, so no version is added. The check is `JobsRepository.countApplicationsUpTo` (at most 100 ids by `company_id` and `job_id`, so the cost does not grow with the Job); it is not in the same transaction as the insert, so a save racing the 100th submit can still land. The Job payload carries `requirementsLocked` (`JobsService.getDetail`).

### 3.24 `application_requirement_results` (model `ApplicationRequirementResult`)
What a Job's **Requirements** said about one Application's CV text (`GLOSSARY.md`, `.scratch/keyword-match/spec.md`). At most one row per Application, written in the submit transaction after the Application and its `cv_texts` row (`ApplicationsRepository.submit`). **Never read by a public route** (checked ticket 09: the public job payload and the submit answer carry no Requirement, result or marker, and `applications.service.spec.ts` pins it). No row is written for an `unreadable`, `failed` or missing CV; a CV under `CV_TEXT_MIN_LENGTH` (100) characters after trimming is stored as `unreadable`. Checked end to end: no schema change was needed.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `application_id` | `applicationId` | `uuid` | NOT NULL, UNIQUE, FK → `applications.id` ON DELETE CASCADE |
| `version` | `version` | `integer` | NOT NULL, **no FK** (the `job_requirement_versions.version` that was checked; with `job_id` it names that row) |
| `results` | `results` | `jsonb` | NOT NULL, **no FK** (per Requirement id: `{ matched, terms }`, shape in §4.6) |
| `missed_must_have` | `missedMustHave` | `boolean` | NOT NULL (a must-have Requirement did not match) |
| `checked_at` | `checkedAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`application_id`): one row per Application, and the key a Re-check upserts on. CHECK `application_requirement_results_version_positive`: `version > 0`. CHECK `application_requirement_results_results_object`: `jsonb_typeof(results) = 'object'`. INDEX (`company_id`), INDEX (`job_id`, `version`) (for "results older than the current version"), plus Prisma's INDEX (`job_id`).
- `version` has no FK on purpose: the version row is identified by (`job_id`, `version`), both rows are removed by the Job's cascade, and Requirement versions are never deleted otherwise. Services copy `company_id` and `job_id` from the Application (§7).
- Written only when the Job has a current Requirements version **and** the Application's CV text is `readable`. A Job with no version, or a missing, `unreadable` or `failed` CV, writes no row. A version whose list is `[]` still writes a row (`results` `{}`, `missed_must_have` false), so the Application counts as checked against that version. The checker is pure, so it cannot fail a submit.
- Applications that existed before a Job had a version, or before this table, have no row.
- **Re-check** (`recheck/`, `RecheckRepository`): an Application needs one when it is not `rejected`, its CV (`files.purpose = 'cv'` and `files.status = 'uploaded'`, the same file `findCvState` reads, joined to `cv_texts`) is `readable`, and it has no row here or a row with `version` below the Job's current version. The count and the next chunk use that same predicate (raw SQL joining `applications`, `files`, `cv_texts` and this table); the chunk also starts after the last Application the run did (by `id`), so a run tries each one once per version, and the count runs when a run starts and again only if the version changes. A chunk's write is `upsert ... conflictOn: { applicationId }` that also refreshes `checked_at`, so a retried chunk or a racing submit leaves one row. Re-check never deletes a row: a rejected Application keeps its old result, and an Application whose CV later stops being `readable` cannot happen (CV text is written once).

### 3.25 `requirement_embeddings` (model `RequirementEmbedding`)
The vector of one **Requirement**'s sentence for one Job and Requirements version (embedding match, Layer 3; `.scratch/candidate-matching/layer3-spec.md` "Database", ADR-0008). Embedded as a *query* (with `REQUIREMENT_QUERY_INSTRUCTION` in front, inside the Ollama embedder). Written by `EmbeddingMatchService` the first time a version is scored, **insert-or-ignore**, and never updated. **Never read by a route.**

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `version` | `version` | `integer` | NOT NULL, **no FK** (the `job_requirement_versions.version` that was embedded; with `job_id` it names that row) |
| `requirement_id` | `requirementId` | `uuid` | NOT NULL, **no FK** (a Requirement's `id` inside that version's JSONB list) |
| `model` | `model` | `text` | NOT NULL (the embedding model id that made `vector`) |
| `dimensions` | `dimensions` | `integer` | NOT NULL (the length the writer declared) |
| `vector` | `vector` | `real[]` | NOT NULL (declared `Float4[]` in the contract; `Float[]` would be `float8[]`: ADR-0008, gate result) |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`job_id`, `version`, `requirement_id`): the key insert-or-ignore (`createAndCount(..., { onConflict: 'skip' })`) watches, so two workers embedding the same Requirement cannot clash and the first writer's vector is the one every run then reads back. INDEX (`company_id`), INDEX (`job_id`) (Prisma adds one for every FK).
- CHECK `requirement_embeddings_version_positive`: `version > 0`. CHECK `requirement_embeddings_dimensions_positive`: `dimensions > 0`. Prisma also adds `CHECK (array_position(vector, NULL) IS NULL)` to every list column (no NULL elements).
- **The database does not check that `array_length(vector, 1) = dimensions`**; `EmbeddingMatchService` does before it writes (a vector of another length is "embedder failed"). The `real[]` column stores single precision: the driver returns the shortest decimal that identifies each `real`, so compare stored vectors through `Math.fround`.
- A Requirements version is immutable, so its vectors are too. A changed model leaves the old rows in place and the Application ends "not scored (model changed)" until a deliberate re-embed (ticket 11). Deleted with the Job or company.

### 3.26 `cv_chunk_embeddings` (model `CvChunkEmbedding`)
The vector of one chunk of an Application's CV text (`chunkCvText` in `@repo/shared`), embedded as a *document*. **The chunk text is not stored**: it is recomputed from `cv_texts` (§3.22) with the same `chunker_version`. Replaced as a whole set whenever the CV is embedded again; a scoring run reuses the stored set, and writes nothing here, when it has one row per chunk, all with the current `CHUNKER_VERSION`, the configured model and that model's vector length (read from the version's Requirement vectors), and none older than the CV's `cv_texts.created_at`. **Never read by a route.**

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `application_id` | `applicationId` | `uuid` | NOT NULL, FK → `applications.id` ON DELETE CASCADE |
| `chunk_index` | `chunkIndex` | `integer` | NOT NULL (position in `chunkCvText(text)`, from 0) |
| `chunker_version` | `chunkerVersion` | `integer` | NOT NULL (`CHUNKER_VERSION` when the chunk was cut) |
| `model` | `model` | `text` | NOT NULL |
| `dimensions` | `dimensions` | `integer` | NOT NULL (declared length, as in §3.25) |
| `vector` | `vector` | `real[]` | NOT NULL |
| `created_at` | `createdAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`application_id`, `chunk_index`). INDEX (`company_id`), INDEX (`job_id`), INDEX (`application_id`) (Prisma adds one for every FK, the last beside the UNIQUE). CHECK `cv_chunk_embeddings_chunk_index_nonnegative`, CHECK `cv_chunk_embeddings_dimensions_positive`, and the no-NULL-element CHECK on `vector`.
- `EmbeddingMatchRepository.replaceChunkVectors` deletes the Application's rows and inserts the new set in one transaction, so scoring the same Application twice never duplicates chunks. They are kept even when the score is "not scored (model changed)": they are valid for the model that made them. Deleted with the Application (and so with the Job or company).

### 3.27 `application_match_scores` (model `ApplicationMatchScore`)
What embedding match made of one Application: one row per Application, advisory, **never read by a public route**. Enums: `MatchScoreStatus`, `MatchScoreReason` (§2).

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `job_id` | `jobId` | `uuid` | NOT NULL, FK → `jobs.id` ON DELETE CASCADE |
| `application_id` | `applicationId` | `uuid` | NOT NULL, UNIQUE, FK → `applications.id` ON DELETE CASCADE |
| `status` | `status` | `text` (`MatchScoreStatus`) | NOT NULL |
| `reason` | `reason` | `text` (`MatchScoreReason`) | NULL; set exactly when `status` is `not_scored` |
| `requirements_version` | `requirementsVersion` | `integer` | NOT NULL, **no FK** (the `job_requirement_versions.version` this row was computed against) |
| `model` | `model` | `text` | NULL (the model that made the vectors compared; null while `pending` and for `cv_unreadable`) |
| `scores` | `scores` | `jsonb` | NOT NULL, DEFAULT `'{}'`, **no FK** (per Requirement id: its best dot product, shape in §4.7; `{}` unless `scored`) |
| `score` | `score` | `double precision` | NULL (the weighted mean of `scores`, only for an `ORDER BY`; null unless `scored`; never displayed) |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, DEFAULT `now()` (refreshed by `saveScore` on the update branch) |

- UNIQUE (`application_id`): the key `saveScore` upserts on. INDEX (`company_id`), INDEX (`job_id`, `requirements_version`) named `application_match_scores_job_version_idx` (the default name is over Prisma's 54-byte limit; for "rows behind the current version"), plus Prisma's INDEX (`job_id`).
- CHECK `application_match_scores_version_positive`, CHECK `application_match_scores_scores_object` (`jsonb_typeof(scores) = 'object'`), CHECK `application_match_scores_reason_iff_not_scored` (`(status = 'not_scored') = (reason IS NOT NULL)`), CHECK `application_match_scores_score_only_when_scored` (`status = 'scored' OR score IS NULL`).
- Written by two repositories. `EmbeddingMatchRepository.saveScore` (an upsert on `application_id`) is called by `EmbeddingMatchService.score` (`embedding-match/`), which the `match-scoring` queue worker, the Re-check run and the re-embed command all call. Outcomes: `scored` (scores, overall, model); `not_scored` with `cv_unreadable` (CV text `unreadable` or `failed`), `embedder_failed` (the embedder threw, or returned a wrong count or a vector not `dimensions` long) or `model_changed` (the stored Requirement vectors and the CV's differ in model or length). **No row** for an Application with no CV file or no `cv_texts` row, and none for a Job with no Requirements or an empty current list; `EMBEDDER` null (Layer 3 off) writes nothing either. `pending` is written by the submit transaction (`ApplicationsRepository.submit`, ticket 07; `not_scored / cv_unreadable` too, for a CV text that is not `readable`; nothing when Layer 3 is off or the Job has no Requirements) and scoring replaces it. When scoring finds the Job's Requirements empty (they were emptied after the submit), it **deletes** the Application's `pending` row (`EmbeddingMatchRepository.deletePendingScore`, filtered by `company_id`, `job_id`, `application_id` and `status = 'pending'`), so "no row = no state" holds and the card does not read "Scoring..." for ever; a `scored` or `not_scored` row is never deleted that way. (An Application whose Layer 3 was switched off after the submit keeps its `pending` row: an open decision, not handled.) The re-embed command asks `score` not to write `embedder_failed` (`retryable`), so a failed re-embed leaves the previous row as it was.
- A stale row (its `requirements_version` below the Job's current version) is the Re-check second stage's to find (ticket 11), and so are no row, a `pending` row not updated for 15 minutes (`PENDING_STALE_MINUTES`) and `not_scored / embedder_failed`. A row whose `model` differs from the configured one, `model_changed`, or a `scored` row whose chunk vectors carry an older `chunker_version`, is the re-embed command's (`embedding-match/reembed.main.ts`).
- Read by three repositories, none of them `EmbeddingMatchRepository` (which only writes this table): `PipelineRepository` (members only, no public route), and, with raw SQL because the ORM cannot join it to files and CV texts, `RecheckRepository` (`countNeedingWithScores` / `findNeedingWithScores`: a `LEFT JOIN` from the Job's Applications, so filtered by the Application's `company_id` and `job_id`) and `ReembedRepository` (`countStale` / `findStale`: every row of **every company** whose `model` differs from the configured one or whose reason is `model_changed`, a deliberate exception to the rule in §7, run only by the re-embed command and never from a request). `PipelineRepository`: the board reads `status`, `reason`, `score` of every row of the Job in ONE query (`findMatchScores`, filtered by `company_id` and `job_id`) and sends each card `matchScore` (`score`, only when `scored`) and `matchState` (`pending` reads `scoring`; no row reads null). The detail reads the one row with its `scores` and the Requirements of `(job_id, requirements_version)` from `job_requirement_versions`, and sends a band per Requirement (`bandOf` on read) and the state; the stored `scores` themselves are never sent. See `.claude/rules/api.md`, "Embedding match on the board and detail".

### 3.28 `application_views` (model `ApplicationView`)
A Member has seen an Application, so it is no longer **Unseen** for them. One row per membership and Application. Written by `PipelineRepository.markSeen` when the candidate sheet is on screen (`POST .../applications/:applicationId/seen`): one `INSERT ... SELECT` that only selects an Application of the company under the addressed Job (else 404, as when the membership was removed meanwhile and the foreign key refuses the row), insert-or-ignore on the pair, so `seen_at` is the first time. "Mark all as seen" (`POST companies/:companySlug/overview/seen-all`) writes no rows: it moves the Member's `memberships.applications_seen_before` to now.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, **no FK** (copied from the membership) |
| `membership_id` | `membershipId` | `uuid` | NOT NULL, FK → `memberships.id` ON DELETE CASCADE |
| `application_id` | `applicationId` | `uuid` | NOT NULL, FK → `applications.id` ON DELETE CASCADE |
| `seen_at` | `seenAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`membership_id`, `application_id`), plus Prisma's INDEX (`membership_id`) and INDEX (`application_id`).

## 4. JSONB shapes

The database does not validate these. The application does, using the Zod schemas and parsers in `packages/shared` (`@repo/shared`).

### 4.1 `form_versions.fields`
An array of at most 50 field objects (`formFieldsSchema` in `form-fields.ts`, checked with `parseFormFields()`). Array order is display order.

```json
[
  {
    "key": "3f1c9a52-6f0e-4b7a-9a43-1d2c8e5b7f10",
    "type": "yes_no",
    "label": "Are you able to work on-site in Cairo?",
    "helpText": null,
    "required": true,
    "config": {}
  }
]
```

| Property | Type | Rules |
|---|---|---|
| `key` | uuid string | Unique within the form. Stays the same across versions for the same question: the builder mints a key only when a question is added (`newField`, a Preset's `build()`) and every save sends the whole list with its keys unchanged. A question deleted and added again gets a new key, so it drops out of a job's `highlighted_question_keys` (§3.5). |
| `type` | string | One of the field types below. |
| `label` | string | Trimmed, 1–200 characters. |
| `helpText` | string or null | Trimmed, at most 500 characters. |
| `required` | boolean | |
| `presetKey` | string, null or absent | Which Preset the question came from (the Preset key, ADR-0004), or `null`/absent for a question built by hand. Optional on every type, sub-questions included, because forms saved before Presets have no such property. Must be a key of the catalog below, on a question of the type the catalog gives it. |
| `config` | object | Shape depends on `type`. |

| Type | `config` | Answer value in `applications.answers` |
|---|---|---|
| `short_text` | `{ "maxLength": 200 }` (1–500) | string, trimmed, at most `maxLength` |
| `long_text` | `{ "maxLength": 1500 }` (1–5000; the builder starts at 1500. Versions published while the maximum was 10000 can hold more) | string, trimmed, at most `maxLength` |
| `single_select` | `{ "options": [{ "id": "uuid", "label": "..." }] }` | option id (string) |
| `multi_select` | `{ "options": [...], "maxSelections": 3 }` (`maxSelections` ≥ 1, or `null` for no limit) | array of distinct option ids |
| `yes_no` | `{}` (no settings) | boolean |
| `number` | `{ "min": 0, "max": 40, "integerOnly": true }` (`min` and `max`: finite numbers or `null` for no limit; `integerOnly`: boolean) | JSON number, finite, within `min`/`max`, a whole number when `integerOnly`. `0` is an answer. Screening rules can use it (§3.5). |
| `date` | `{ "min": "2026-01-01", "max": null }` (`min` and `max`: ISO `YYYY-MM-DD` dates or `null`) | ISO `YYYY-MM-DD` string: a calendar date with no time or timezone, within `min`/`max` |
| `url` | `{}` | string, trimmed, at most 2,048 characters, parsed with the platform `URL` and accepted only for `http:` or `https:` |
| `file` (an Attachment) | `{ "kinds": ["document"], "maxSizeMb": 5, "maxDurationSeconds": null }` (`kinds`: a list of exactly one of `document`, `image`, `video`, `audio`; `maxSizeMb`: a whole number from 1 to the kind's maximum, which is 20 for `document` and `image`, 100 for `video` and 25 for `audio` (the builder suggests 5, 10, 100 and 10); `maxDurationSeconds`: a whole number ≥ 1, required when the kind is `video` or `audio` and null otherwise; `parseFormFields` refuses both mistakes, with the missing one reported on `config.maxDurationSeconds`. Form versions published before the one-kind rule are not re-validated and may hold several kinds or a larger size) | file id (uuid string) of a `files` row uploaded for this question (§7). `document` means PDF and DOCX, `image` means JPEG, PNG and WebP (never SVG) (`FILE_KIND_TYPES` in `packages/shared/src/files.ts`). `video` means MP4, MOV and WebM and `audio` means MP3, M4A, WAV, OGG and WebM audio (ticket 09). Those lists are the types a file is declared and stored as; `matchAllowedType` maps other names onto them (`audio/x-m4a`, `audio/x-wav`, `audio/mp3`, parameters such as `audio/ogg; codecs=opus`) and lets `video/mp4` and `video/webm` stand for `audio/mp4` and `audio/webm` where a question allows audio but not video, because those containers cannot say whether they carry pictures. The previous config (`allowedTypes`, 1–25 MB) was replaced; no stored form ever contained a file question. |
| `repeating_group` (a Repeating group, ADR-0004) | `{ "fields": [<question>, ...], "maxEntries": 5 }` (`fields`: at least one sub-question, each a `short_text`, `long_text`, `single_select`, `multi_select`, `yes_no`, `number`, `date` or `url` question with the usual `key`, `type`, `label`, `helpText`, `required` and `config`; `maxEntries`: whole number 1–10) | array of Entries: objects keyed by sub-question key, each value shaped as that sub-question's answer in this table (see §4.2) |

Rules across properties:

- `options` has 2–50 entries. Option labels are trimmed, 1–100 characters.
- Option ids are unique within a field. Options are referenced by `id`, not label, so relabelling an option does not break old answers.
- `maxSelections` cannot exceed the number of options.
- `number`: `min` may not be above `max` (reported on `config.min`). `date`: `min` and `max` must be real ISO `YYYY-MM-DD` dates (`2026-02-30` and `2026-2-5` are refused) and `min` may not be after `max` (reported on `config.min`). `url` has no config. None of the three has rules in its config (the retired field-level reject properties are dropped by the schema); Screening rules live on the Job (§3.5), and cover number and date but not URL. They are leaf types, so they work inside a Repeating group through the same checks.
- Dates are checked with the platform's `Temporal.PlainDate.from(value, { overflow: 'reject' })` plus a round trip to the same text (`packages/shared/src/dates.ts`). The shared package uses plain `Temporal` (typed through `"esnext.temporal"` in its `lib`); Node >= 26 supplies it on the server and the web app loads a polyfill. `0` counts as an answer when blank Entries are dropped.
- A repeating group counts as one question toward the 50-question limit; its sub-questions do not count.
- A group's sub-questions can't be `file` questions or other groups (`parseFormFields` reports it on the sub-question's `type`), and the group needs at least one.
- Questions carry no reject or flag rules (ADR-0005: Screening rules live on the Job). Form versions saved before that may still hold the two retired field-level reject properties; `parseFormFields` drops them (an unknown option id in one is no error) and `toPublicFields()` removes them from what applicants get.
- Question keys are unique across the whole form, sub-questions included: a sub-question can't reuse a top-level key or another sub-question's key. Option ids, option rules and `maxSelections` inside a sub-question follow the same rules as above.

**Preset keys.** A Preset key says what a question asks for and survives relabelling, so a future CV autofill can find a school or a job title wherever the recruiter put it. The catalog (`PRESET_KEY_TYPES` in `packages/shared/src/preset-keys.ts`) maps each key to the question type it requires:

| Preset | Keys (type) |
|---|---|
| Education | `education` (`repeating_group`); `education.school`, `education.field_of_study` (`short_text`); `education.start_year`, `education.end_year` (`number`); `education.degree` (`single_select`) |
| Experience | `experience` (`repeating_group`); `experience.job_title`, `experience.company` (`short_text`); `experience.start_date`, `experience.end_date` (`date`); `experience.description` (`long_text`) |
| Contact | `contact.linkedin_url`, `contact.portfolio_url`, `contact.github_url` (`url`); `contact.location` (`short_text`). Each is a single-question Preset (web: `presets.ts`): optional, labelled "LinkedIn profile", "Portfolio or website", "GitHub profile" and "Where are you based?" (max 100 characters). |

- **The catalog is append-only.** A key is never removed and never changed to another type. The one exception: the four year/date keys above were retyped in place from `short_text` (ADR-0004, "One-time exception"; the owner confirmed on 2026-10-25 that nothing was published anywhere). It is not a precedent. A published form version is immutable and keeps the keys it was saved with, and editing the draft copied from it runs `parseFormFields` again; if a key had left the catalog or changed type, that old form could no longer be loaded or edited. To retire a Preset, stop offering it in the builder and keep its keys.
- **Preset definitions** (web: `form-builder/presets.ts`). Education: School (short text, required), Degree (single choice, required), Field of study (short text), Start year and End year (`number`, whole numbers, 1950 to 2100, optional; End year's help text: "An expected year is fine if you have not finished yet."). Experience: Job title and Company (short text, required), Start date (`date`, required), End date (`date`, optional, help text "Leave blank if this is your current job"), What you did there (long text). Answers are therefore JSON numbers and ISO `YYYY-MM-DD` strings inside each Entry.
- `parseFormFields` refuses an unknown key and a key on a question of the wrong type (for example `education.school` on a yes/no, or `education` on a short text), each reported on the question's `presetKey` path (`<index>.presetKey`, or `<index>.config.fields.<childIndex>.presetKey` for a sub-question).
- A Preset key can be used once per scope: once among the form's top-level questions, and once inside each group. The second use is refused on its own `presetKey` path. The same sub-question key (`education.school`, say) in two different groups is fine.
- The catalog checks a Preset key against its question type only, not against its parent: it does not require `education.school` to sit inside the `education` group (a hand-edited or future form could put it elsewhere). A future autofill must therefore look for a sub-question key inside the group that carries the matching group key, not anywhere on the form.
- `toPublicFields()` keeps `presetKey` on every question, sub-questions included; it is not private.
- Relabelling a question does not clear its `presetKey` (accepted trade-off: autofill only pre-fills values the applicant reviews before sending).

**Reject rules** are not part of a form (ADR-0005). The stored versions that still carry the retired ones never reach applicants: `toPublicFields()` rebuilds those configs without them.

Name, email, and phone are not part of `fields`. They are fixed inputs on every form and are stored in `candidates`.

### 4.2 `applications.answers`
An object keyed by field key, checked with `parseAnswers()` in `answers.ts` against the published form version at submit time:

```json
{
  "3f1c9a52-6f0e-4b7a-9a43-1d2c8e5b7f10": true,
  "a8d2e7b1-0c4f-4e9d-8b21-5f6a7c8d9e01": "I have four years of experience with..."
}
```

- Unanswered optional fields are omitted. Empty strings and empty arrays count as unanswered.
- Keys that are not fields of the form are rejected.
- **Repeating group answers.** The answer to a `repeating_group` is an array of Entries, in display order. An Entry is an object keyed by sub-question key (Entries have no ids of their own):

  ```json
  {
    "7a9e4c10-5d2b-4f83-9c6a-0b1d2e3f4a50": [
      { "b1c2d3e4-f5a6-4b78-8c9d-0e1f2a3b4c5d": "Cairo University", "d9e8f7a6-b5c4-4d32-a1b0-9f8e7d6c5b4a": "44444444-4444-4444-8444-444444444444" },
      { "b1c2d3e4-f5a6-4b78-8c9d-0e1f2a3b4c5d": "AUC" }
    ]
  }
  ```

  - Each sub-answer is checked by the same per-question check as a top-level answer, so length, option membership, selection limit and yes/no rules apply unchanged. `false` is an answer.
  - Fully blank Entries (every sub-answer empty) are dropped. A required group with no Entries left fails with "This question needs an answer."; an optional one is omitted from `answers`. An Entry with any answer must satisfy its sub-questions' own `required` flags.
  - More Entries than `maxEntries`, an answer that is not an array, an Entry that is not an object, and a key in an Entry that isn't a sub-question are rejected. `maxEntries` is checked against the Entries left after the blank ones are dropped, so a request with blank extras beyond the limit is not an error (the apply page's "Add another" stops at the limit, but the API does not count blank cards).
  - Errors from a group use the path `<groupKey>.<index>.<childKey>`, where `index` is the Entry's position in the submitted array (blank Entries still take up an index). Two kinds of group-answer error are not at that three-part path: an Entry that is not an object is reported at `<groupKey>.<index>`, and "too many Entries" (like "not an array" and a missing required group) at `<groupKey>` itself.
  - Screening rules ignore groups, and `toPublicFields()` passes them through whole.
- **Known gap (size):** nothing caps the total size of `answers` beyond the request limits: the API's JSON body is limited to body-parser's default `100kb` (no override in `main.ts`) and a Server Action to 1MB. A form with several `long_text` questions answered at their limit (up to 5,000 characters each, or more on versions published under the old maximum) can already be refused with a 413. Not handled yet.

### 4.2a `applications.flags`

`[{ "ruleId": "uuid", "questionKey": "uuid", "questionLabel": "...", "reason": "..." }]` (`ScreeningFlag` in `packages/shared/src/screening-rules.ts`): the Screening rules with outcome `flag` that fired when the application was submitted, in rule order; `[]` for none. Written once, in the submit transaction, and never changed: the label and reason are stored text, so editing or deleting a rule (or the question) later does not rewrite them. `ruleId` and `questionKey` have no FK and may point at a rule or question that no longer exists. Members only: no public route returns it. Older applications read as `[]`.

### 4.3 `application_events.data`

| Event type | Written when | `data` | Stages | `actor_id` |
|---|---|---|---|---|
| `applied` | An application is submitted | `{ "source": "linkedin" }` (or `null`) | `NULL` → first stage | `NULL` |
| `auto_rejected` | A reject Screening rule fired on submit | `{ "rules": [{ "ruleId": "uuid", "questionKey": "uuid", "questionLabel": "...", "outcome": "reject", "reason": "..." }] }` (events before the Screening rules change hold `{ "fieldKey", "fieldLabel" }`) | first stage → rejected stage | `NULL` |
| `flagged` | One or more flag Screening rules fired on submit | `{ "rules": [{ "ruleId": "uuid", "questionKey": "uuid", "questionLabel": "...", "reason": "..." }] }` (the same list as `applications.flags`) | `NULL` → the stage the application was placed in (first stage, or rejected stage when a reject also fired) | `NULL` |
| `stage_changed` | Moved to a `normal` stage | `{ "fromStageName": "...", "toStageName": "..." }` | from → to | user |
| `hired` | Moved to the `hired` stage | `{ "fromStageName": "...", "toStageName": "..." }` | from → to | user |
| `rejected` | Moved to the `rejected` stage | `{ "fromStageName": "...", "toStageName": "..." }` | from → to | user |
| `note_added` | A note is added | `{ "noteId": "uuid" }` | `NULL` | note author |
| `rated` | A Member gives or changes their Rating | `{ "previous": { "overall": 3, "criteria": {} } \| null, "current": { "overall": 4, "criteria": { "communication": 5 } }, "stage": "Interview" }` | `NULL` | the rater |
| `withdrawn` | Not written yet | | | |

A rejected-on-submit application is created directly in the Rejected stage with `status = 'rejected'`. It gets both an `applied` and an `auto_rejected` event (carrying the reject rules only). If flag rules also fired, a `flagged` event follows (flag rules only) and `applications.flags` holds them; with no flag rule fired there is no `flagged` event.

A `rated` event is written on every save of a Rating, even one that changes nothing. `previous` is the Member's Rating as read inside the same transaction (`null` for a first rating), `current` is what was stored (including scores carried over for Criteria the Job no longer uses), and `stage` is the name of the Application's stage when it was rated.

### 4.4 `ratings.criteria`

An object from a Criterion key (the catalog `RATING_CRITERIA` in `packages/shared/src/rating-criteria.ts`) to a whole score 1 to 5: `{ "communication": 5, "culture_fit": 3 }`. A Criterion the Member did not score is absent; a value is never `null` (the request's `null` removes the key). It may hold keys the Job no longer uses: a save carries those over untouched (§7). The database checks only that it is an object; the keys and the range are checked by `saveRatingSchema` and `checkRatingCriteria`.

### 4.5 `job_requirement_versions.requirements`
A JSON array of at most `REQUIREMENTS_LIMIT` (10) objects `{ id, text, tier: 'must_have' | 'nice_to_have', keywords: string[] }` (`requirementsSchema` in `packages/shared/src/requirements.ts`; 0 to 15 keywords of 1 to 40 characters, text up to 200; an empty list is valid since Layer 3 ticket 04, versions stored earlier all have at least one). The `id` is a UUID that stays the same when the manager edits that Requirement, so later result rows can name it; ids are unique within a list. Order is the manager's display order and counts as a change.

### 4.6 `application_requirement_results.results`
A JSON object keyed by Requirement `id` (a UUID from the checked version's list): `{ "<requirementId>": { "matched": true, "terms": ["Golang"] } }` (`RequirementMatches` in `packages/shared/src/requirements.ts`). `terms` are the keywords, as the manager listed them, that matched. `matched` is `null` ("not checked", `terms: []`) for a Requirement with no keywords; it is neither a hit nor a miss, and `missed_must_have` ignores it. Results stored before keywords became optional only hold `true` or `false`. Every Requirement of the checked version has a key; `{}` for an empty version. Keys may name Requirements a later version dropped.

### 4.7 `application_match_scores.scores`
A JSON object keyed by Requirement `id` (a UUID from the scored version's list) to that Requirement's score, a plain number: the mean of its best two dot products over the CV's chunks (`SCORE_TOP_CHUNKS`, since `CHUNKER_VERSION` 2; 1 was the single best): `{ "<requirementId>": 0.6747 }` (`ApplicationScore.requirements` from `scoreApplication` in `packages/shared/src/embedding-match.ts`). Every Requirement of the version has a key when the row is `scored`; `{}` otherwise. No band is stored: `bandOf(score)` is applied on read.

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

## 7. Rules enforced in the application

The database cannot check these, so the services must:

- `company_id` on a child row equals the `company_id` of its parent. It is copied from the parent on insert, and every read filters by it.
- Columns without an FK (`application_events.company_id`/`from_stage_id`/`to_stage_id`/`actor_id`, `notes.company_id`, `ratings.company_id`, `application_views.company_id`, `form_versions.created_by`, `oidc_states.link_session_id`, `jobs.highlighted_question_keys`, `jobs.rating_criteria`, `jobs.screening_rules`) hold valid ids at the time of writing. `jobs.highlighted_question_keys` holds Question keys inside a JSONB array (so Postgres could not enforce an FK anyway), checked when they are written, not afterwards: see the next rule. `jobs.rating_criteria` holds catalog keys (strings, not ids of any table) inside a JSONB array: they are checked when written (`saveRatingCriteriaSchema`: only keys in `RATING_CRITERIA`, at most five, no repeats), and because the catalog is append-only they stay valid forever.
- `jobs.screening_rules` holds question keys and option ids inside a JSONB array (no FK possible), checked when written by `parseScreeningRules` against the latest published form, not afterwards. It is replaced in one unconditional `UPDATE` (`JobsRepository.replaceScreeningRules`), the same deliberate exception as the two lists above: a setting, so last-write-wins loses no data.
- Publishing a `form_versions` draft is refused (400) when the Job's stored `screening_rules` would point at nothing in the draft: `FormsService.publish` checks every rule's `questionKey` is still a top-level question of the same type and every `condition.optionIds` entry is still one of its options (`brokenScreeningRules`). Relabelling, adding and reordering are fine. Saving a draft is never blocked.
- `jobs.rating_criteria` is replaced in one unconditional `UPDATE` (`JobsRepository.replaceRatingCriteria`), the same deliberate exception to conditional writes as the Highlighted questions: it is a preference, so last-write-wins loses no data. Saving it never changes or deletes a Rating; a Criterion the Job dropped keeps its old scores on the Ratings that have them.
- A Rating (`ratings`) is written only by `PipelineService.rate` for the **caller's own** row (the user comes from the session, never the body), on an Application of the caller's company and the URL's Job (else 404), in any status, and only with Criteria scores that are in the Job's current `rating_criteria` (else 400, paths `criteria.<key>`). The new `criteria` is the Member's existing object, minus each key sent as `null`, plus each number sent; every other key is kept, so a score for a Criterion the Job dropped survives a re-rate. The read of the old row, the upsert and the `rated` event are one transaction. The write is deliberately last-write-wins, an exception to the conditional-write rule: it is the Member's own preference-like data, and the worst case of two tabs saving at once is a slightly wrong `previous` in the event. Ratings are never removed through the API, and never appear on a public route.
- `jobs.highlighted_question_keys` is saved only after `checkHighlightKeys` (`@repo/shared`) accepts every key against the job's **latest published** form version: each must be a top-level Question of a single-answer type (not a file, a Repeating group or a group's sub-question). A job with no published version can't save any (409). A key can go stale later, when a newer published version drops the Question; stale keys are **not** removed at publish. Anything that reads the list filters it against the latest published form, and the next save replaces the whole list. That save is one unconditional `UPDATE`, a deliberate exception to the conditional writes used everywhere else (`.claude/rules/api.md`, "Concurrency and error conventions"): the list is a display preference, so two people saving at once is last-write-wins and loses no data.
- An Application is **Unseen** for a membership when its Job is `open`, it was submitted **after** that membership's `applications_seen_before`, there is no `application_views` row for the pair, and it is either `active` or **still where a reject Screening rule put it** (`applications.screening_rejected`, so one that was moved back and then rejected by a colleague is not Unseen again). Interviewers are never shown the auto-rejected ones. Whether it is Unseen is not stored: `OverviewRepository` works it out on each read, the same way for the rows and for the total. The total stops at 100 (`NEW_APPLICATIONS_COUNT_LIMIT`, `@repo/shared`), reading newest first, and the web shows that as "99+". It reads the company's open Job ids first and filters `job_id` by them, so no other company's Jobs are read and no `application_events` row is needed to filter.
- `applications.screening_rejected` is `true` only while the Application is still where a reject Screening rule put it at submit. `ApplicationsService.submit` sets it with `status = 'rejected'`, and `PipelineRepository.move`, the one write that takes an Application elsewhere, sets it `false` in the same conditional `UPDATE`, whatever the target stage. A new way of changing `status` or `stage_id` must clear it too.
- An Application is **waiting for a user's rating** (company overview, Interviewers only) when it is `active`, its Job is `open`, its Stage's `public_label` is `interview`, and there is no `ratings` row for the pair (`application_id`, `user_id`); when it was submitted does not matter. The overview also leaves out the ones it is showing under New applications.
- `ApplicationsRepository.submit` moves `jobs.last_application_at` to the new Application's `submitted_at`, as the last write of its transaction, when the value read with the Job was NULL or more than 12 hours old (`lastApplicationStaleBefore`). The `UPDATE` repeats that condition, so concurrent submits can't both move it, and updating no row is not an error. It also sets `jobs.updated_at`. There is no Application delete; one added later would have to recompute this column.
- `applications.stage_id` belongs to the same job as the application. A move is rejected unless the target is one of the job's stages.
- `applications.form_version_id` is the job's latest published version at submit time, and `applications.answers` is valid against its fields.
- A published `form_versions` row is never modified. Draft updates and publishing are conditional on `published_at IS NULL`.
- `form_versions.cv_mode` is saved together with `fields`, and publishing keeps it. A published version's `cv_mode` is never changed.
- A `files` row is attached to an application (and becomes `uploaded`) only if it belongs to the same job, matches the purpose and field key, is still unattached and `pending`, and is attached in the same transaction that creates the application. A CV id is accepted only when the form version's `cv_mode` is not `off`, and is required when it is `required`. `file` answers in `applications.answers` must reference such a row. (`ApplicationsRepository.submit` does the conditional attach inside its transaction for the CV and for every file answer: a `file` answer is attached with `purpose = 'answer'` and `field_key` = the question's key, so a file uploaded for another question, another job, or as the CV cannot be used. A refused attach fails the submit with a 409 whose `errors` point at the file's step: `cvFileId` for the CV, the question key for an Attachment. Create-upload checks the declared type and size against the question's `config`; the submit-time check (below) allows only the bytes of the question's kinds.)
- Before the transaction, each referenced file is checked against the bucket (§9, "Submit-time check"): the object must exist, have exactly `size_bytes`, and its bytes must be an allowed format. A file that fails is deleted from the bucket and its row removed, and the submit fails with a 400 whose `errors` point at the question (`cvFileId` for the CV). Duplicate-application and validation failures happen before or after this step without touching files, so those files stay `pending` and a retry with the same ids works. The attach then stores the sniffed type in `mime_type`.
- A `cv_texts` row is written by `ApplicationsRepository.submit` in the same transaction as the Application and the attach, after the attach (so a refused file rolls it back), and only when the Application has a CV. `ApplicationsService.buildCvText` builds it: the text is cut by `normalizeCvText`, the status recomputed by `resolveCvTextStatus` (only `failed` is believed from the client; no `cvText` sent means `failed` with empty text), and `result` is `extractContactSuggestions(text, <the form version's fields>)` with `extractor_version = CV_EXTRACTOR_VERSION`, never anything the client sent. A `cvText` sent when the form's `cv_mode` is `off` or no CV was sent is ignored. A text never fails a submit. No route reads the table back; keep it out of every payload (`applications.service.spec.ts`, "no CV text reaches the public routes").
- Creating an upload (`POST /api/public/:company/:job/uploads`) is allowed only for an open job, and validates the declared name, type and size against the published form version (for the CV: PDF or DOCX, up to 5 MB, and `cv_mode` not `off`; for an answer: the file question named by `fieldKey` must be on that version, and the type must be one of its `kinds` and the size within its `maxSizeMb`) before any row or URL exists.
- A job can be opened only if it has a published form version. Opening and closing are conditional on the current `status`.
- On every stage move, `applications.status` follows the target stage's kind (`normal` → `active`, `hired` → `hired`, `rejected` → `rejected`). It is updated in the same transaction as `stage_id`, together with an `application_events` row. The update is conditional on the application still being in its source stage, so concurrent moves get a 409 instead of overwriting each other. A move is also refused (409) when the sender names the stage they were looking at (`fromStageId`) and the application is no longer in it, so an out-of-date screen can't undo a colleague's reject or hire.
- Every state change writes its `application_events` row in the same transaction. Events are never updated or deleted.
- Each job has exactly one `hired` and one `rejected` stage (currently guaranteed by `DEFAULT_STAGES`).
- Emails are normalized (trim, NFC, lowercase) before they are written to `users` or `candidates`.
- `email_tokens` and `oidc_states` rows are consumed with one atomic `DELETE … RETURNING`, so a link or a callback works exactly once. Saving a row first deletes expired rows and enforces a cap, so anyone asking for links or starting logins can't grow the tables without bound (the store contracts in `@nestjs/authentication`'s `email-token-store.interface.d.ts` and `oidc-state-store.interface.d.ts`).
- The refresh-token and MFA stores (`@nestjs/authentication`'s `refresh-token-store.interface.d.ts` and `mfa-store.interface.d.ts`) rely on single atomic writes, never a read followed by a write: `markRefreshTokenUsed` is `UPDATE … WHERE used_at IS NULL` (one winner per token, the rest are a reuse), `claimTotpStep` is an update that only raises `last_used_step`, `consumeRecoveryCode` is one `DELETE`, and `saveTotp` is an upsert whose `last_used_step` is `GREATEST(stored, new)` so it is never lowered. `recordMfaFailure` is deliberately three separate statements without a transaction (insert, prune, count) so that every recorded attempt is visible to the next caller at once. A revocation row can exist before or after the family's tokens, which is why `revoked_refresh_families` has no FK.
- A Google sign-in is matched to a user through `identities` (`provider`, `subject`) only. Linking a new identity to an existing user by email is allowed only when both Google and `users.email_verified` say the address is verified.
- `job_requirement_versions.company_id` is copied from the Job on insert. `JobsService.saveRequirements` reads the Job's current version (highest `version`), compares the new list with it (deep equality, order counts) and, if it differs, inserts `version + 1` in a single `INSERT`; a unique violation on (`job_id`, `version`) means another save won, answered as a 409. Versions are never updated, so older ones stay exactly as saved. No public route and no Application payload carries Requirements (`applications.service.spec.ts`, "no Requirement reaches the public routes").
- Embedding match (Layer 3, §3.25 to §3.27) copies `company_id` and `job_id` from the Application (or the Job) on insert and filters by them on every request-time read and write (`EmbeddingMatchRepository`, `PipelineRepository`, `RecheckRepository`). The one exception is `ReembedRepository`, which the re-embed command uses to find stale rows across all companies (a model change is global) and then passes each row's own `company_id` and `job_id` on to the scoring and delete calls. `requirement_embeddings.version`/`requirement_id` and `application_match_scores.requirements_version` hold ids of a JSONB list or of an immutable version row, so they have no FK and are valid when written. The database does not check `array_length(vector, 1) = dimensions`: `EmbeddingMatchService` rejects a vector of another length before any write. Requirement vectors are written insert-or-ignore and read back, so a run always scores with the first writer's vectors; the chunk set and the score row are replaced, never appended.

## 8. Not built yet

These come from the original design and are not in `contract.prisma`. When one is added, move it into sections 2–7.

### 8.1 Planned tables

**`candidate_accounts`**: a platform-wide identity for a candidate. It is created only when someone proves they own the email by using a login link, and only the verified candidate can edit it.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `email` | `text` | NOT NULL, UNIQUE, lowercase CHECK |
| `name` | `text` | NULL |
| `phone` | `text` | NULL |
| `verified_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |
| `last_login_at` | `timestamptz` | NULL |
| `created_at`, `updated_at` | `timestamptz` | as usual |

It also adds `candidates.account_id uuid NULL` (FK → `candidate_accounts.id` ON DELETE SET NULL) and INDEX (`candidates.account_id`), INDEX (`candidates.email`). When a login token is used, set `account_id` on every `candidates` row whose email matches.

**`login_tokens`**: magic-link tokens for candidates. They are keyed by email, not account, because the account may not exist until the link is used.

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `email` | `text` | NOT NULL, INDEX |
| `token_hash` | `text` | NOT NULL, UNIQUE (SHA-256 of the token; never store the raw token) |
| `expires_at` | `timestamptz` | NOT NULL, INDEX (for the cleanup job) |
| `used_at` | `timestamptz` | NULL |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` |

**`scores`**: a reviewer's rating of an application overall, or of one answer. Adds `score_added` (`{ "scoreId": "uuid", "value": 4 }`) to `ApplicationEventType`. *The overall part is built as `ratings` (§3.16) with a `rated` event; only the per-answer score (`field_key`) and the comment are still planned.*

| Column | Type | Constraints |
|---|---|---|
| `id` | `uuid` | PK |
| `company_id` | `uuid` | NOT NULL, FK → `companies.id` ON DELETE CASCADE |
| `application_id` | `uuid` | NOT NULL, FK → `applications.id` ON DELETE CASCADE |
| `reviewer_id` | `uuid` | NOT NULL, FK → `users.id` ON DELETE CASCADE |
| `field_key` | `uuid` | NULL (NULL means an overall score) |
| `value` | `smallint` | NOT NULL, CHECK `value BETWEEN 1 AND 5` |
| `comment` | `text` | NULL |
| `created_at`, `updated_at` | `timestamptz` | as usual |

- UNIQUE NULLS NOT DISTINCT (`application_id`, `reviewer_id`, `field_key`): one score per reviewer per answer, and one overall score. Needs PostgreSQL 15+.

### 8.2 Constraints and indexes from the original design that aren't applied

- `stages`: UNIQUE (`job_id`, `kind`) WHERE `kind <> 'normal'`; CHECK `position >= 0`; make UNIQUE (`job_id`, `position`) DEFERRABLE INITIALLY DEFERRED so stages can be reordered inside one transaction. These matter once stages become editable.
- `form_versions`: CHECK `jsonb_typeof(fields) = 'array'`.
- `applications`: CHECK `jsonb_typeof(answers) = 'object'`; GIN INDEX on `answers` using `jsonb_path_ops` for filtering by custom fields.
- FKs on the "no FK" columns: `application_events.company_id` → `companies` (CASCADE), `from_stage_id`/`to_stage_id` → `stages` (SET NULL), `actor_id` → `users` (SET NULL); `notes.company_id` → `companies` (CASCADE); `form_versions.created_by` → `users` (SET NULL).

### 8.3 Later features

- **Invitations** (inviting teammates by email): add with the team feature. For now, members are added directly by email.
- **Emails sent to candidates:** adds `email_sent` (`{ "template": "application_received" }`) to `ApplicationEventType`, and uses `applications.rejection_notified_at`.
- **Structured question types:** `number`, `date` and `url` are built in the shared package (§4.1); the web builder, apply page and candidate sheet support them, and the Education and Experience Presets use them for their years and dates (§4.1). Structured education and work history are built (§4.1: the `repeating_group` type and the Education and Experience Presets), and timed answers exist as video and audio Attachments (§9). CV text is stored (`cv_texts`, §3.22); the browser reader and autofill (which reads each question's `presetKey`) are not built yet. Not built: recruiter-saved Presets.
- **Server-side video processing:** video and audio Attachments already exist (§3.12, §9). What is not built is anything the server does to the media itself (transcoding, thumbnails), which would need extra columns on `files`.
- **Billing and plans.**

## 9. Object storage

Applicant files live in an S3-compatible bucket (RustFS locally; the provider is a deploy-time choice through `S3_*` settings). The `files` table (§3.12) is the index.

- **Object keys** are `companies/<companyId>/jobs/<jobId>/files/<fileId>` (`buildObjectKey` in `apps/api/src/storage/storage.ts`). The applicant's file name is untrusted and lives only in `files.original_name`; it never appears in a key.
- **Upload flow.** The browser never calls the API. The web app's Server Action `createUpload` asks the API for a pending `files` row and a presigned PUT URL; the browser then PUTs the bytes straight to the bucket. Presigned URLs are minted one per chosen file and are never part of the cached public job.
- **The presigned PUT signs `content-type` and `content-length`** (`StorageService.createUpload`). The AWS presigner never signs `content-type` on its own, so it is added through `signableHeaders`; `content-length` is signed because `ContentLength` is set. The S3 client is created with `requestChecksumCalculation: 'WHEN_REQUIRED'`, because the default puts a CRC32 of an empty body into the URL's query string.
- **Finding: RustFS enforces the signed length and type.** Checked against `rustfs/rustfs:latest` (2026-10-16) with a scratch key: with the URL signed for 10 bytes of `application/pdf`, a PUT of exactly that succeeds (HEAD shows 10 bytes, `application/pdf`); a PUT of 20 bytes, of 5 bytes, or with `Content-Type: text/html` is refused with 403 `SignatureDoesNotMatch` and creates no object. This is the bucket checking the signature, so any S3-compatible provider that verifies SigV4 signed headers should do the same, but AWS S3 and R2 have not been tested here. The submit-time check below stays the backstop for providers or situations where that is not enforced (a truncated or swapped object, a different provider).
- **Submit-time check.** `ApplicationsService.submit` verifies the referenced files before the Application transaction, all of them in parallel (except the whole-file second look below) and reporting errors in the form's order (CV first), with two `StorageService` calls using the API's own credentials: `readLeadingBytes` (one `GetObject` with `Range: bytes=0-65535`, which gives both the leading bytes and, from `Content-Range`, the total size: the object exists and its size equals `files.size_bytes`; there is no separate `HeadObject`) and `deleteObject` (`DeleteObject`, only after every file has been checked). A missing key is `NoSuchKey`; an empty object answers `InvalidRange` and counts as size 0. RustFS answers this way (checked 2026-12-25); R2 documents the same (`Range` on `GetObject`, a 206 with `Content-Range`) but has not been tried. The bytes go to `sniffFileType` (`apps/api/src/storage/file-sniff.ts`), which calls `fileTypeFromBuffer` from `file-type` and returns the detected MIME type. A CV must be `application/pdf` or the DOCX type, and an Attachment must be one of its question's kinds (`allowedContentTypes(config.kinds)`; the sniffed type goes through `matchAllowedType`, and the allowed type it stands for is what is stored); anything else (a renamed program, a plain zip, text, an SVG) is refused. 64 KiB (`SNIFF_BYTES`) is read because `file-type` calls a zip a DOCX only when `[Content_Types].xml`, normally the first entry, lies wholly inside the bytes it is given; cut inside that entry it answers `application/zip`. **Second looks**, only when the first one fails: (1) nothing recognised: `sniffFileType` accepts `%PDF-` after leading blank space (tab, line feed, form feed, carriage return, space), because `file-type` wants it at the first byte. Only a PDF is accepted this way, since the same function guards company logos. (2) A plain zip in a slot that allows a DOCX: some programs write `[Content_Types].xml` late, so the whole file is read once (`readLeadingBytes` with the file's own size) and looked at again. That happens only for a file bigger than the first read and within both the slot's own size limit and the 20 MB any document may have (a question published before "one kind per question" can take documents and video up to 100 MB); a bigger zip is refused as before. Whole reads run one at a time within a submit, so at most one file (5 MB for a CV) is in memory per submit. All the reads of one submit, the first looks and the whole reads together, share one limit of 30 seconds (`FILE_READS_LIMIT_MS`), because the storage client's own limits count each call on its own and end a silent body (5 seconds) but not a slow one. A read that fails or runs out of time fails the submit and deletes nothing. **Video and audio (ticket 09), checked against `file-type` 22.2.0 with hand-built fixtures (`apps/api/src/storage/media-sniff.spec.ts`):** an MP4 (brand `isom`) is `video/mp4`; a MOV is `video/quicktime` (brand `qt  `, or a file starting with `moov`, `free`, `wide` or `mdat`); any WebM is `video/webm` whether it has a video track or only audio (it reads the EBML DocType, not the tracks); an MP3 is `audio/mpeg` with or without an ID3 tag; an M4A (brand `M4A `) is `audio/x-m4a`, but an audio-only MP4 with brand `mp42` or `isom` is `video/mp4`; a WAV is `audio/wav`; Ogg Vorbis is `audio/ogg` and Ogg Opus is `audio/ogg; codecs=opus`. An Ogg whose codec it cannot tell is `application/ogg` and Ogg Theora is `video/ogg`; both are refused. All of these are decided from the first bytes (the `ftyp` box, the EBML header, the RIFF header and the Ogg page are at the start), so the 64 KiB read copes with a 100 MB MP4 or MOV; an MP3 whose ID3 tag (cover art) is longer than the read is still called `audio/mpeg`, because `file-type` answers MP3 when the declared tag runs past the bytes it has. The consequence for the allowlist is that a WebM or MP4 sniffed as `video/*` must be accepted for an audio question (see `matchAllowedType`). `file-type` is a best-effort signature check, not a validator: a file with a valid PDF header can still be malformed. A refused file's object is deleted first, then its row (conditional on `pending` and unattached); if the bucket cannot delete, the row stays `pending` so a cleanup job can find the object, and the failure is logged.
- **CORS.** The browser's PUT is cross-origin, so the bucket needs rules. Locally they are `docker/rustfs-cors.json`, applied by the `createbuckets` service (`aws s3api put-bucket-cors`; RustFS supports it, verified with a preflight from an allowed and a disallowed origin). To apply them to an existing local setup run `docker compose up createbuckets`. The rules allow `PUT`, `GET`, `HEAD`, any request header, and the web app's origins (`https://localhost:3000`, `http://localhost:3000`); add another origin (for example a LAN address) to that file. Production needs the same rules on its bucket, with the production web origin and no wildcard: on S3 or R2, set the bucket's CORS configuration to `[{"AllowedOrigins":["https://<web-origin>"],"AllowedMethods":["PUT","GET","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]`.
- **Time limits.** Every call the API makes to the bucket has them (`STORAGE_TIME_LIMITS` in `apps/api/src/storage/storage.service.ts`): 3 seconds to connect, 10 seconds for the response to start and 5 seconds of silence, for each of the client's three attempts, so a call the bucket never answers fails within about 30 seconds. The reads of one submit's file check also share a limit of 30 seconds (`FILE_READS_LIMIT_MS`, "Second looks" above). A timeout says nothing about the file: the submit fails with a 500, no object and no row is deleted, and the same submit works once the bucket answers.
- **Recruiter downloads.** Members (interviewers included) get an Application's files with its detail, `GET /api/companies/:c/jobs/:j/applications/:id` (`files`, metadata only, `uploaded` files only), and a presigned GET for one with `.../files/:fileId/download`, which answers `{ url, expiresInSeconds }`. Only `uploaded` files of that company, job and Application are found; anything else is 404. The URL is `GetObjectCommand` with `ResponseContentDisposition` (`attachmentDisposition` in `apps/api/src/storage/storage.ts`), so the bucket answers `Content-Disposition: attachment; filename="<ASCII fallback>"; filename*=UTF-8''<percent-encoded original name>` (RFC 6266 section 4.3, RFC 8187 section 3.2.1); the override is part of the signed query string. The TTL is `DOWNLOAD_URL_TTL_SECONDS` (300). Opening a file writes no `application_events` row. Checked against a live RustFS (2026-10-16): the disposition and content-type overrides are both honoured, with a `Content-Disposition` and, for the view link, a `Content-Type` that differ from what the object was stored with; S3 and R2 are not tested here.
- **Inline viewing** (ticket 06). `.../files/:fileId/view` answers the same `{ url, expiresInSeconds }` (3600 for video and audio, `MEDIA_VIEW_URL_TTL_SECONDS`, because playing and seeking keep requesting the same link; 300 for documents and images) with a presigned GET whose `ResponseContentDisposition` is `inline; filename=...` (`inlineDisposition`) and whose `ResponseContentType` is pinned to the file's stored `mime_type` (`StorageService.createViewUrl`), so the bucket serves the type we recorded whatever the object's own metadata says (RustFS does not add `X-Content-Type-Options: nosniff`, so the forced type is what keeps a hostile object from being sniffed into a page). The API issues it only for types in `previewKindOf` (`packages/shared/src/file-preview.ts`: PDF, DOCX, the image types JPEG, PNG and WebP, video and audio; the sheet plays video and audio in the browser's own `<video controls>` and `<audio controls>` on this link, which the bucket serves with range support); any other type is 400, so an inline link for `text/html` or SVG cannot exist. The browser uses it four ways: a PDF in an `<iframe src>` (the browser's own viewer, on the bucket's origin), an image in an `<img src>` (ticket 08; no CORS is needed for an image element, and an image can't run script even from a file that lied about its type), a video or audio file in a native `<video>` or `<audio>` element (ticket 09; same reasoning as the image: no script runs from a media element), and a DOCX read with `fetch` from the web app's origin, which is why the CORS rules above must list `GET`. DOCX bytes are rendered in the browser (`docx-preview`, see `.claude/rules/web.md`) and never sent to a third party.
- **Known debt** (out of scope for the file-uploads work; tracked here so it is not forgotten):
  - **Orphaned pending uploads.** A pending `files` row and its object are never deleted when the applicant removes or replaces a file, retries an upload, abandons the form, or never submits. Only a file that fails the submit-time check is cleaned up. The `(status, created_at)` index is there for a future job that deletes pending rows (and their objects) older than some age.
  - **No bucket lifecycle rules.** Nothing expires objects by age, and nothing aborts incomplete multipart uploads. A bucket lifecycle rule (for example expire objects under `companies/` that have no row) needs per-provider setup and is not configured locally or documented for production.
  - **No retention policy.** Files of rejected or old Applications are kept forever, with their Application. There is no rule for when to delete them, no deletion on request, and deleting a `files` row does not delete its object (§3.12).
  - **Storage provider and egress.** The provider is a deploy-time choice made through the `S3_*` settings and needs no code change (`S3_FORCE_PATH_STYLE` covers path-style endpoints). Recruiters read files through presigned GETs straight from the bucket, so every preview and download is bucket egress, and video makes that the main cost: a 100 MB video watched or downloaded five times is 500 MB out. AWS S3 charges per GB of egress and has the widest feature set; an S3-compatible provider with free egress, such as Cloudflare R2, charges for storage and operations only, which suits media-heavy hiring. The trade-off is compatibility: the signed-header enforcement, the CORS rules and the response-header overrides recorded here were checked against RustFS only, so re-run them against the chosen provider (§9 findings) before relying on them. The size cap (per kind, at most 100 MB per question) and the 5 MB CV limit bound the worst case per file either way.

### Company logos (the public bucket)

Uploaded logos are the only objects anyone can read without a signed URL (ADR-0009).

- **Bucket and key.** A second bucket, `S3_PUBLIC_BUCKET`, on the same endpoint and credentials. One object per company, `<companyId>/logo` (`companyLogoKey` in `packages/shared/src/company-logo.ts`), no extension, overwritten by the next upload. It is stored with the sniffed `Content-Type` and `Cache-Control: public, max-age=31536000, immutable`.
- **Address.** `<S3_PUBLIC_URL>/<companyId>/logo?v=<logo_uploaded_at in ms>` (`companyLogo`, same file). The `?v=` makes each upload a new URL.
- **Writing.** Only the API writes it: `PUT /api/companies/:slug/logo` (multipart field `file`, owner or admin). It takes PNG, JPEG or WebP by the file's bytes (`sniffFileType`; never SVG, GIF or animated PNG), at most 900 KB. `PATCH /api/companies/:slug` with a `logoUrl` (a string or `null`) clears `logo_uploaded_at` and then deletes the object; without `logoUrl` the logo stays.
- **Access.** Anonymous users get `s3:GetObject` and nothing else: no listing, no writes. Locally `createbuckets` creates the bucket and applies `docker/rustfs-public-policy.json` (`aws s3api put-bucket-policy`; run `docker compose up createbuckets` on an existing setup). No CORS rules: an `<img>` needs none, and no browser writes here.
- **Checked against RustFS** (2026-12-23): an anonymous GET of an object is 200 with and without `?v=`; a missing key, listing either bucket, and an anonymous PUT or DELETE are 403.
- **Production, before deploying.** Create the bucket; allow anonymous reads of objects only (the same statement as the local policy, with the production bucket name; how a provider grants public reads differs, and AWS S3 and R2 have not been tested); let the API's credentials put and delete there; set `S3_PUBLIC_BUCKET` and `S3_PUBLIC_URL` (`https://`, the address the objects are served from). The API refuses to boot without them. A CDN in front must keep the query string in its cache key.
