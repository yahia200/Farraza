# Embedding match

Part of [the database schema](../db-schema.md). Section numbers are the same everywhere, so "`docs/db-schema.md` §3.5" is found through the table there.

### 3.25 `requirement_embeddings` (model `RequirementEmbedding`)
The vector of one **Requirement**'s sentence for one Job and Requirements version (embedding match, Layer 3; `.scratch/candidate-matching/layer3-spec.md` "Database", ADR-0008). Embedded as a *query* (with `REQUIREMENT_QUERY_INSTRUCTION` in front, inside the Ollama embedder). Written by `EmbeddingMatchService` the first time a version is scored, **insert-or-ignore**, and never updated. **Only those of the Job's current version are kept.** **Never read by a route.**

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

- UNIQUE (`job_id`, `version`, `requirement_id`): the key insert-or-ignore (`createAndCount(..., { onConflict: 'skip' })`) watches, so two runs embedding the same Requirement cannot clash and the first writer's vector is the one every run then reads back. INDEX (`company_id`), INDEX (`job_id`) (Prisma adds one for every FK).
- CHECK `requirement_embeddings_version_positive`: `version > 0`. CHECK `requirement_embeddings_dimensions_positive`: `dimensions > 0`. Prisma also adds `CHECK (array_position(vector, NULL) IS NULL)` to every list column (no NULL elements).
- **The database does not check that `array_length(vector, 1) = dimensions`**; `EmbeddingMatchService` does before it writes (a vector of another length is "embedder failed"). The `real[]` column stores single precision: the driver returns the shortest decimal that identifies each `real`, so compare stored vectors through `Math.fround`.
- **Deleted when a newer version is saved**, for every older version of the Job and also when the new list is empty: `JobsRepository.createRequirementVersion`, in the transaction of the insert, so a refused save deletes nothing. The versions themselves (§3.23) and the scores stay. A scoring that stores vectors of a version that is no longer current deletes them again (`EmbeddingMatchRepository.deleteOutdatedRequirementVectors`). In a very small window, between the save's delete and its commit, it can't see that yet, and those vectors stay until the next save. Older ones from before 2026-12-31 are deleted by hand with `apps/api/scripts/delete-old-requirement-vectors.sql`.
- A Requirements version is immutable, so its vectors are too. A changed model leaves the old rows in place and the Application ends "not scored (model changed)" until a deliberate re-embed (ticket 11). Deleted with the Job or company.

### 3.26 `cv_chunk_embeddings` (model `CvChunkEmbedding`)
**Not used since 2026-12-31** (ADR-0011): scoring makes the vectors of a CV, compares them and drops them, so nothing reads or writes this table. It is still in the contract because dropping it is a release of its own (`.scratch/free-tier/issues/11-drop-the-empty-cv-vectors-table.md`), after which the API can't go back to a version that stores them.

It held the vector of each chunk of an Application's CV text (`chunkCvText` in `@repo/shared`), embedded as a *document*. A database with rows from before is emptied by hand with `apps/api/scripts/empty-cv-vectors.sql`, once only the API that doesn't use the table is running. That can't be undone. The script refuses while a `scored` row that has CV vectors is without its `chunker_version` (§3.27).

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
- Rows are deleted with the Application (and so with the Job or company).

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
| `chunker_version` | `chunkerVersion` | `integer` | NULL (`CHUNKER_VERSION` when the score was made; null unless `scored`, and on a score from before the column until it is filled in) |
| `updated_at` | `updatedAt` | `timestamptz` | NOT NULL, DEFAULT `now()` (refreshed by `saveScore` when it updates) |

- UNIQUE (`application_id`): the key `saveScore` writes by. INDEX (`company_id`), INDEX (`job_id`, `requirements_version`) named `application_match_scores_job_version_idx` (the default name is over Prisma's 54-byte limit; for "rows behind the current version"), plus Prisma's INDEX (`job_id`).
- CHECK `application_match_scores_version_positive`, CHECK `application_match_scores_scores_object` (`jsonb_typeof(scores) = 'object'`), CHECK `application_match_scores_reason_iff_not_scored` (`(status = 'not_scored') = (reason IS NOT NULL)`), CHECK `application_match_scores_score_only_when_scored` (`status = 'scored' OR score IS NULL`).
- **Chunker version**: `saveScore` writes it with a score and empties it when the row ends `not_scored`. No CHECK ties it to `status`, because the API from before the column doesn't empty it, and such a CHECK would refuse its write. A database with scores from before the column needs `apps/api/scripts/fill-chunker-versions.sql` run once, after only the API that writes the column is running (safe to run again: it changes only empty scores, from the CV vectors in §3.26).
- Written by two repositories. `EmbeddingMatchRepository.saveScore` (insert-or-ignore on `application_id`, else an update that leaves a row of a newer `requirements_version` alone, and a `scored` row of the same version when the new outcome is `embedder_failed`) is called by `EmbeddingMatchService.score` (`embedding-match/`), which the submit, the Re-check run and the re-embed command all call. Outcomes: `scored` (scores, overall, model, chunker version); `not_scored` with `cv_unreadable` (CV text `unreadable` or `failed`), `embedder_failed` (the embedder threw, or returned a wrong count or a vector not `dimensions` long) or `model_changed` (the stored Requirement vectors and the CV's new ones differ in model or length). **No row** for an Application with no CV file or no `cv_texts` row, and none for a Job with no Requirements or an empty current list; `EMBEDDER` null (Layer 3 off) writes nothing either. `pending` is written by the submit transaction (`ApplicationsRepository.submit`, ticket 07; `not_scored / cv_unreadable` too, for a CV text that is not `readable`; nothing when Layer 3 is off or the Job has no Requirements) and scoring replaces it. When scoring finds the Job's Requirements empty (they were emptied after the submit), it **deletes** the Application's `pending` row (`EmbeddingMatchRepository.deletePendingScore`, filtered by `company_id`, `job_id`, `application_id` and `status = 'pending'`), so "no row = no state" holds and its state is not `scoring` for ever; a `scored` or `not_scored` row is never deleted that way. (An Application whose Layer 3 was switched off after the submit keeps its `pending` row: an open decision, not handled.) The submit and the re-embed command ask `score` not to write `embedder_failed` (`keepRowOnEmbedderFailure`): a failed re-embed leaves the previous row as it was, and a submit whose scoring failed in any way ends its own row with `EmbeddingMatchRepository.failPendingScore`, a conditional update (same four-column filter as `deletePendingScore`) to `not_scored / embedder_failed`.
- A stale row (its `requirements_version` below the Job's current version) is the Re-check second stage's to find (ticket 11), and so are no row, a `pending` row not updated for 1 minute (`PENDING_STALE_MINUTES`) and `not_scored / embedder_failed`. A row whose `model` differs from the configured one, `model_changed`, or a `scored` row with another `chunker_version` than the current one or none, is the re-embed command's (`embedding-match/reembed.main.ts`).
- Read by three repositories, none of them `EmbeddingMatchRepository` (which only writes this table): `PipelineRepository` (members only, no public route), and, with raw SQL because the ORM cannot join it to files and CV texts, `RecheckRepository` (`countNeedingWithScores` / `findNeedingWithScores`: a `LEFT JOIN` from the Job's Applications, so filtered by the Application's `company_id` and `job_id`) and `ReembedRepository` (`countStale` / `findStale`: every row of **every company** whose `model` differs from the configured one, whose reason is `model_changed`, or that is `scored` with another chunker version or none, a deliberate exception to the rule in §7, run only by the re-embed command and never from a request). `PipelineRepository`: the board reads `requirements_version`, `status`, `score` of every row of the Job in ONE query (`findMatchScores`, filtered by `company_id` and `job_id`), and breaks ties in the Match rank with a `score` of the current version. The number itself is never sent. The detail reads `requirements_version`, `status` and `reason` of the one row and sends the version and the state. No route reads `scores`: they stay stored, but nothing on screen uses them. See `.claude/rules/api/pipeline.md`, "Embedding match on the detail".

### 4.7 `application_match_scores.scores`
A JSON object keyed by Requirement `id` (a UUID from the scored version's list) to that Requirement's score, a plain number: the mean of its best two dot products over the CV's chunks (`SCORE_TOP_CHUNKS`, since `CHUNKER_VERSION` 2; 1 was the single best): `{ "<requirementId>": 0.6747 }` (`ApplicationScore.requirements` from `scoreApplication` in `packages/shared/src/embedding-match.ts`). Every Requirement of the version has a key when the row is `scored`; `{}` otherwise. No route reads it.
