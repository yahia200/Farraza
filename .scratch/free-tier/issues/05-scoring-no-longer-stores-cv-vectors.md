# 05: Scoring no longer stores CV vectors

**What to build:** A submit, a Re-check and the re-embed command score a CV as before, but no vector of a CV stays in the database. Ranks don't change. Spec: "Match scores without stored vectors", stories 19 to 22 and 25; ADR-0011.

**Blocked by:** 04 (until then the re-embed command needs the stored vectors to find old scores)

**Status:** ready-for-agent

- [x] Every scoring makes the CV's vectors from its text, compares them and keeps only the score. Nothing reads or writes the CV vectors table any more
- [x] The code that only served stored vectors is gone, with its specs. The re-embed command's report no longer counts cleared CV vectors
- [x] The outcomes, the time limits and the rule that a better score is never replaced are the same. The specs about them needed no change
- [x] Service specs: each scoring embeds the CV and stores none of it; the same CV and Requirements give the same score as before; with the embedder down, a Re-check still updates the keyword result
- [x] A one-off SQL script empties the CV vectors table. It refuses, and changes nothing, while a `scored` row that has CV vectors is missing its chunker version
- [x] The script is checked on a scratch database (never `hiring`), both when it refuses and when it empties. The numbers are in this ticket's comments
- [x] The table stays in the contract until ticket 11
- [x] The existing Re-check end-to-end tests: those about ranks need no change, and a comment that says CVs have stored vectors is corrected. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [x] ADR-0008, ADR-0011, the database schema docs and the guides for scoring and Re-check say what is true now
- [x] `pnpm check` passes

## Comments

**The script** is `apps/api/scripts/empty-cv-vectors.sql`. Checked on scratch database `freetier_05` (dropped), filled by the audit's `scale.sql`: 39,945 scores, 243 of them with CV vectors, 1,944 vectors in all.

- Three scored rows with CV vectors lost their number, and two others became `not_scored`, one with a number and one without. The script stopped: "3 scores with CV vectors have no chunker version. Nothing was changed." The 1,944 vectors and all scores were the same as before (compared by hash).
- After `fill-chunker-versions.sql` (`UPDATE 3`) it removed 1,944 vectors and changed no score. The table went from 720 kB to 48 kB. These vectors hold one repeated number, which Postgres compresses, so real ones free far more.
- A second run removed 0.
- A scored row without the number and without CV vectors does not stop it. The re-embed command scores that one again.

**Also gone, because only the stored vectors used them:** `Embedder.model` (the property, not the `model` of a result) and the CV text's `createdAt` in scoring and Re-check.

**The specs.** Those about outcomes, time limits and never replacing a better score are as they were. The spec with the embedder down during a Re-check existed already (`recheck.service.spec.ts`, "ends while the embedder is down"). In the submit's list of database calls that can fail, the call that stored CV vectors is gone.

**End-to-end tests:** no test changed, only two comments (`support/embedder.ts` and A-41 in `open-findings.spec.ts`). Not run.
