# Jobs, forms and stages

Part of [the database schema](../db-schema.md). Section numbers are the same everywhere, so "`docs/db-schema.md` §3.5" is found through the table there.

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
- `last_application_at` is when an Application was last submitted to the Job, whatever its status, so the company overview can find quiet and recent Jobs without reading `applications`; only for the few that would be quiet does it count them, because a full Job never is. It is written only at submit and only when the stored value is NULL or more than 12 hours old (§7), so it can lag the newest Application by up to 12 hours. NULL with no Application.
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
| `file` (an Attachment) | `{ "kinds": ["document"], "maxSizeMb": 5, "maxDurationSeconds": null }` (`kinds`: a list of exactly one of `document`, `image`, `video`, `audio`; `maxSizeMb`: a whole number from 1 to the kind's maximum, which is 10 for `document` and `image`, and 25 for `video` and `audio` (the builder suggests 5, 10, 25 and 10); `maxDurationSeconds`: a whole number ≥ 1, required when the kind is `video` or `audio` and null otherwise; `parseFormFields` refuses both mistakes, with the missing one reported on `config.maxDurationSeconds`. Published form versions are not re-validated: older ones may hold several kinds or a larger size (up to 20 MB for `document` and `image`, 100 for `video`)) | file id (uuid string) of a `files` row uploaded for this question (§7). `document` means PDF and DOCX, `image` means JPEG, PNG and WebP (never SVG) (`FILE_KIND_TYPES` in `packages/shared/src/files.ts`). `video` means MP4, MOV and WebM and `audio` means MP3, M4A, WAV, OGG and WebM audio (ticket 09). Those lists are the types a file is declared and stored as; `matchAllowedType` maps other names onto them (`audio/x-m4a`, `audio/x-wav`, `audio/mp3`, parameters such as `audio/ogg; codecs=opus`) and lets `video/mp4` and `video/webm` stand for `audio/mp4` and `audio/webm` where a question allows audio but not video, because those containers cannot say whether they carry pictures. The previous config (`allowedTypes`, 1–25 MB) was replaced; no stored form ever contained a file question. |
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

### 4.5 `job_requirement_versions.requirements`
A JSON array of at most `REQUIREMENTS_LIMIT` (10) objects `{ id, text, tier: 'must_have' | 'nice_to_have', keywords: string[] }` (`requirementsSchema` in `packages/shared/src/requirements.ts`; 0 to 15 keywords of 1 to 40 characters, text up to 200; an empty list is valid since Layer 3 ticket 04, versions stored earlier all have at least one). The `id` is a UUID that stays the same when the manager edits that Requirement, so later result rows can name it; ids are unique within a list. Order is the manager's display order and counts as a change.
