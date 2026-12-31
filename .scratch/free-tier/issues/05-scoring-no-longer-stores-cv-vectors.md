# 05: Scoring no longer stores CV vectors

**What to build:** A submit, a Re-check and the re-embed command score a CV as before, but no vector of a CV stays in the database. Ranks don't change. Spec: "Match scores without stored vectors", stories 19 to 22 and 25; ADR-0011.

**Blocked by:** 04 (until then the re-embed command needs the stored vectors to find old scores)

**Status:** ready-for-agent

- [ ] Every scoring makes the CV's vectors from its text, compares them and keeps only the score. Nothing reads or writes the CV vectors table any more
- [ ] The code that only served stored vectors is gone, with its specs. The re-embed command's report no longer counts cleared CV vectors
- [ ] The outcomes, the time limits and the rule that a better score is never replaced are the same. The specs about them needed no change
- [ ] Service specs: each scoring embeds the CV and stores none of it; the same CV and Requirements give the same score as before; with the embedder down, a Re-check still updates the keyword result
- [ ] A one-off SQL script empties the CV vectors table. It refuses, and changes nothing, while a `scored` row that has CV vectors is missing its chunker version
- [ ] The script is checked on a scratch database (never `hiring`), both when it refuses and when it empties. The numbers are in this ticket's comments
- [ ] The table stays in the contract until ticket 11
- [ ] The existing Re-check end-to-end tests: those about ranks need no change, and a comment that says CVs have stored vectors is corrected. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [ ] ADR-0008, ADR-0011, the database schema docs and the guides for scoring and Re-check say what is true now
- [ ] `pnpm check` passes
