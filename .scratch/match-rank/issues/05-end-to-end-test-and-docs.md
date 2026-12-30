# 05: End-to-end test and the remaining docs

**What to build:** One end-to-end test of the whole feature, and docs that describe the product as it now is. Spec: "Testing Decisions" (seam 4), "Docs", "Release order".

**Blocked by:** 03, 04

**Status:** ready-for-agent

- [ ] One new end-to-end test: Applications with different keyword matches show the right ranks; sorting by the header orders them with "–" last; after the Requirements change the ranks are "–" until a Re-check. Type-checked and linted, not run: the owner runs the suite only before a push to `main`
- [ ] **Match rank** is in `GLOSSARY.md`. Avoid: score, rating, grade
- [ ] ADR-0008's line that says bands leave the API, the backlog's Layer 3 and pagination items, and its item on saying that the rank is a suggestion match what was built
- [ ] A note at the top of the Layer 3 spec points to this spec
- [ ] Nothing outside history (`.trail/`, resolved tickets, snapshots) still describes the labels, the cutoffs or "Sort by score" as current
- [ ] The release order of the spec is written where the owner will look when releasing, with the script's name. Correct its step 4: after a rollback, empty all counts first (the statement is in the header of `fill-matched-counts.sql`), then run the script, because an old Re-check leaves wrong counts that are not empty
