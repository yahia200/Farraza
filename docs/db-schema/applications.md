# Candidates and applications

Part of [the database schema](../db-schema.md). Section numbers are the same everywhere, so "`docs/db-schema.md` §3.5" is found through the table there.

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
- `screening_rejected` is written `true` by the submit when a reject Screening rule fired, and `false` by every stage move.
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
| `must_haves_matched` | `mustHavesMatched` | `integer` | (how many must-have Requirements matched; NULL = not filled in yet) |
| `nice_to_haves_matched` | `niceToHavesMatched` | `integer` | (how many nice-to-have Requirements matched; NULL = not filled in yet) |
| `checked_at` | `checkedAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`application_id`): one row per Application, and the key a Re-check writes by. CHECK `application_requirement_results_version_positive`: `version > 0`. CHECK `application_requirement_results_results_object`: `jsonb_typeof(results) = 'object'`. CHECK `application_requirement_results_matched_counts`: both matched counts are NULL, or both are 0 or more. INDEX (`company_id`), INDEX (`job_id`, `version`) (for "results older than the current version"), plus Prisma's INDEX (`job_id`).
- `version` has no FK on purpose: the version row is identified by (`job_id`, `version`), both rows are removed by the Job's cascade, and Requirement versions are never deleted otherwise. Services copy `company_id` and `job_id` from the Application (§7).
- Written only when the Job has a current Requirements version **and** the Application's CV text is `readable`. A Job with no version, or a missing, `unreadable` or `failed` CV, writes no row. A version whose list is `[]` still writes a row (`results` `{}`, `missed_must_have` false, both matched counts 0), so the Application counts as checked against that version. The checker is pure, so it cannot fail a submit.
- **Matched counts** (`matchedCounts` in `packages/shared/src/requirements.ts`): the submit and the Re-check write both in the same statement as `results`, all from one call of `checkRequirements` there. A Requirement without keywords is not counted, and one with keywords but no stored result did not match. NULL means a row from before the columns, never 0. A database that had such rows needs `apps/api/scripts/fill-matched-counts.sql` run once, after the API that writes the columns is deployed (safe to run again: it changes only NULL rows). The board reads them, with `version`, `missed_must_have` and `results` (to name the missed must-haves), for the Match rank (`PipelineRepository.findRequirementResults`, `pipeline/match-rank.ts`). An older API's Re-check replaces `results` and leaves the counts as they were, so after a rollback they must be emptied before the script runs again (the statement is in the script).
- Applications that existed before a Job had a version, or before this table, have no row.
- **Re-check** (`recheck/`, `RecheckRepository`): an Application needs one when it is not `rejected`, its CV (`files.purpose = 'cv'` and `files.status = 'uploaded'`, the same file `findCvState` reads, joined to `cv_texts`) is `readable`, and it has no row here or a row with `version` below the Job's current version. The count and the next chunk use that same predicate (raw SQL joining `applications`, `files`, `cv_texts` and this table); the chunk also starts after the last Application the run did (by `id`), so a run tries each one once per version. A run is a chain of requests from the open page (`.claude/rules/api/recheck.md`), and each one ends with a count of what is left after that Application. Each result is written with `RecheckRepository.saveResult`: insert-or-ignore on `application_id`, else an update that also refreshes `checked_at` and only takes a row whose `version` is not newer. So overlapping runs leave one row, and one still on the older version cannot undo a newer result. Re-check never deletes a row: a rejected Application keeps its old result, and an Application whose CV later stops being `readable` cannot happen (CV text is written once).

### 3.28 `application_views` (model `ApplicationView`)
A Member has seen an Application, so it is no longer **Unseen** for them. One row per membership and Application. Written by `PipelineRepository.markSeen` when the candidate sheet is on screen (`POST .../applications/:applicationId/seen`): one `INSERT ... SELECT` that only selects an Application of the company under the addressed Job (else 404, as when the membership was removed meanwhile and the foreign key refuses the row), insert-or-ignore on the pair, so `seen_at` is the first time. "Mark all as seen" (`POST companies/:companySlug/overview/seen-all`) writes no rows: it moves the Member's `memberships.applications_seen_before` to now; finishing a review with nobody left (`POST .../overview/finish-review`) moves it to when the newest person reviewed applied, never backwards.

| Column | Field | Type | Constraints |
|---|---|---|---|
| `id` | `id` | `uuid` | PK, DEFAULT `gen_random_uuid()` |
| `company_id` | `companyId` | `uuid` | NOT NULL, **no FK** (copied from the membership) |
| `membership_id` | `membershipId` | `uuid` | NOT NULL, FK → `memberships.id` ON DELETE CASCADE |
| `application_id` | `applicationId` | `uuid` | NOT NULL, FK → `applications.id` ON DELETE CASCADE |
| `seen_at` | `seenAt` | `timestamptz` | NOT NULL, DEFAULT `now()` |

- UNIQUE (`membership_id`, `application_id`), plus Prisma's INDEX (`membership_id`) and INDEX (`application_id`).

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

### 4.6 `application_requirement_results.results`
A JSON object keyed by Requirement `id` (a UUID from the checked version's list): `{ "<requirementId>": { "matched": true, "terms": ["Golang"] } }` (`RequirementMatches` in `packages/shared/src/requirements.ts`). `terms` are the keywords, as the manager listed them, that matched. `matched` is `null` ("not checked", `terms: []`) for a Requirement with no keywords; it is neither a hit nor a miss, and `missed_must_have` and the matched counts ignore it. Results stored before keywords became optional only hold `true` or `false`. Every Requirement of the checked version has a key; `{}` for an empty version. Keys may name Requirements a later version dropped.
