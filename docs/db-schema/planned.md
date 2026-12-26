# Not built yet

Part of [the database schema](../db-schema.md). Section numbers are the same everywhere, so "`docs/db-schema.md` §3.5" is found through the table there.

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
