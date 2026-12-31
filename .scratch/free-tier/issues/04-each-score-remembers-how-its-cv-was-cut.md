# 04: Each score remembers how its CV was cut

**What to build:** Every match score also stores the chunker version it was made with, so the re-embed command finds old scores without looking at the CV vectors. Nothing on screen changes. Spec: "Match scores without stored vectors", stories 27 and 28.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] One new optional whole number on the match score row. Contract emitted, the snapshot and ref files committed as past schema commits did
- [ ] It is written together with a score, and is empty for `pending` and `not_scored`. A row that goes from scored to not scored loses it
- [ ] The re-embed command calls a `scored` row old when its number is another one or missing. It no longer reads the CV vectors to decide that
- [ ] Service specs: an older number, a missing number, the current number, and a second run that finds nothing
- [ ] A one-off SQL script copies the number from the CV vectors to scores that have none. It changes only those rows, so a second run changes 0
- [ ] The script is checked on a scratch database (never `hiring`), which is dropped afterwards. The numbers are in this ticket's comments
- [ ] The API that is live today keeps working on a database with the new column
- [ ] The database schema docs, the scoring guide and the audit's test data are updated
- [ ] `pnpm check` passes
