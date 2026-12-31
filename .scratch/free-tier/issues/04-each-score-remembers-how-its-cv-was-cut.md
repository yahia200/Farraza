# 04: Each score remembers how its CV was cut

**What to build:** Every match score also stores the chunker version it was made with, so the re-embed command finds old scores without looking at the CV vectors. Nothing on screen changes. Spec: "Match scores without stored vectors", stories 27 and 28.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] One new optional whole number on the match score row. Contract emitted, the snapshot and ref files committed as past schema commits did
- [x] It is written together with a score, and is empty for `pending` and `not_scored`. A row that goes from scored to not scored loses it
- [x] The re-embed command calls a `scored` row old when its number is another one or missing. It no longer reads the CV vectors to decide that
- [x] Service specs: an older number, a missing number, the current number, and a second run that finds nothing
- [x] A one-off SQL script copies the number from the CV vectors to scores that have none. It changes only those rows, so a second run changes 0
- [x] The script is checked on a scratch database (never `hiring`), which is dropped afterwards. The numbers are in this ticket's comments
- [x] The API that is live today keeps working on a database with the new column
- [x] The database schema docs, the scoring guide and the audit's test data are updated
- [x] `pnpm check` passes

## Comments

**For tickets 05 and 06**

- Column `chunker_version` (`chunkerVersion` on `ApplicationMatchScore`), nullable. `MatchScoreInput` asks for it when `status` is `scored`, and scoring gives it `CHUNKER_VERSION` itself, not the number on the chunk vectors.
- No CHECK ties it to `status`. The live API doesn't know the column, so it leaves the number when it turns a score into `not_scored`, and a CHECK would refuse that write. So test `status = 'scored'` together with the number.
- The re-embed command no longer reads the CV vectors to find old scores. It still deletes those of another model (`deleteStaleChunkVectors`), which is ticket 05's to remove.

**The fill script** is `apps/api/scripts/fill-chunker-versions.sql`. Checked on scratch database `freetier_04` (dropped): the schema of before with the 39,945 scores of `scale.sql`, 243 of them with CV vectors, then the new column added with `prisma db update` (its preview listed only that one column).

- 100 CVs were set to version 3, one to a mix of 1 and 3, five scores to `not_scored`, and one score already had a number.
- First run: `UPDATE 237`. That is the 243 without the five `not_scored` and the one that had a number. 100 got 3 and 137 got 1, the mixed one included. Second run: `UPDATE 0`.
- No other column changed, and no scored row with CV vectors was left without a number. The 39,702 scores without CV vectors stay empty, so the re-embed command would score them again.

**The live API on the new column:** the code of `feat/free-tier` before this ticket, connected to that database, scored a `not_scored` and a scored row, turned a scored row with a number into `not_scored`, and read the board's scores, the Re-check count and the re-embed count. No error.

**The new re-embed queries** ran on the same database: `countStale` and `findStale` both gave 39,843, the same as a count written by hand. The count reads the whole table, in 6 ms.

**After a rollback** the live API's new scores have no number, so the script must run again after the next release (ticket 10 says so). A score that it replaced keeps its old number. That is right as long as both versions have the same `CHUNKER_VERSION`.
