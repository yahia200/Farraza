# CV vectors are not stored; a Re-check makes them again

Status: accepted and built (2026-12-31). The empty table is still there: a later release drops it ([ticket 11](../../.scratch/free-tier/issues/11-drop-the-empty-cv-vectors-table.md))

Replaces the part of [ADR-0008](0008-embeddings-behind-an-embedder-interface-and-stored-as-real-arrays.md) that stores CV vectors. The rest of that ADR stands, including how Requirement vectors are stored.

We stop storing the vectors of a CV (`cv_chunk_embeddings`). Scoring makes them, calculates the score, saves the score and throws the vectors away. They are the largest thing in the database and almost nothing reads them, while the free Neon plan stops accepting new data at 1 GB.

## Why

- **They take most of the space.** A typical CV has 18 vectors of 5,931 bytes each with indexes, about 107 KB of the roughly 114 KB an Application takes. By that estimate 1 GB holds about 9,400 Applications with them, and very roughly 150,000 without.
- **The Match rank never reads them.** It uses the saved keyword counts and then the saved score (`apps/api/src/pipeline/match-rank.ts`).
- **Only repeated scoring reuses them:** a Re-check after the Requirements changed. Requirements lock at 100 Applications (`REQUIREMENT_EDIT_LIMIT`), so one edit puts at most 99 CVs behind.
- **They can always be made again** from the CV text, which we keep.

## What stays

- The CV file and its text (`cv_texts`).
- The keyword result and the score of each Application.
- The vectors of a Job's current Requirements. They are few, and every new Application is compared with them. Those of older versions are deleted when a new one is saved ([decision 4](../../.scratch/free-tier/decisions.md)).

## Considered options

- **Keep storing them**: rejected. Re-checks stay fast, but storage runs out about 15 times sooner.
- **Store each number in one byte instead of four**: rejected. Measured at 1,562 bytes a vector instead of 5,931, so a CV still takes about 27 KB, and its effect on scores was not tested.
- **Shorter vectors**: rejected. 512 numbers or fewer made the ranking worse in the test of 2026-11-18.
- **Delete them when a Job locks**: rejected. It saves less and adds a cleanup step that can fail.

## Consequences

- A Re-check calls the embedder once more for every CV it scores, so it is slower. How much slower on Workers AI has not been measured.
- Each of those CVs costs about 1 to 2 of the 10,000 free neurons a day, so an edit costs about 200 at most.
- If the embedder is down or its daily limit is used up, a Re-check still updates the keyword result. The score stays missing until a later Re-check, and ties in the rank stay unbroken.
- The database no longer holds a CV in vector form. A search across Jobs ("candidates like this one") would have to embed every CV again first.

## What the build had to handle

1. The re-embed command found scores made by old chunking through `cv_chunk_embeddings.chunker_version`. Each score now has the number itself (`application_match_scores.chunker_version`), and `apps/api/scripts/fill-chunker-versions.sql` copies it for existing rows. That must happen **before** the table is emptied, or old scores can no longer be told apart. `apps/api/scripts/empty-cv-vectors.sql` refuses until it has.
2. Drop the table only once no older API version can still start, because that version reads and writes it.
3. What only served stored vectors is gone: `replaceChunkVectors`, `findChunkVectors`, `deleteStaleChunkVectors` and `isStillCurrent`.
4. Dropping a table is destructive, so `prisma db update` asks for confirmation (`apps/api/node_modules/@prisma/orm-postgres/skills/prisma-8/references/contract.md`; seen in ADR-0008's gate result).
5. Update `docs/db-schema.md`, `docs/db-schema/match-scores.md`, `docs/db-schema/rules.md`, `.claude/rules/api/embedding-match.md` and `.claude/rules/api/recheck.md`.

## Not verified

The Application counts are estimates from a local measurement with random vectors and a typical CV length, not from real use.

References: [Neon plans, "Storage"](https://neon.com/docs/introduction/plans#storage) (1 GB per project, writes fail at the limit), [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) (10,000 free neurons a day).
