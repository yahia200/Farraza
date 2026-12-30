# 02: The board payload carries the Match rank

**What to build:** `GET .../applications` gives each card its `matchRank` (null, or the rank with its two matched counts) and the board one `matchRank` object (the Job's two totals and whether a Re-check is needed; null without current Requirements). Spec: "What is ranked", "The order", "API". Stories 5 to 7, 9 to 18, 21 to 23, 29, 31.

The card's old score and state stay beside it until ticket 03 has moved the web app off them.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] One pure function in the pipeline feature takes the rows and returns the ranks; the ranking rule is nowhere else
- [ ] Board specs, through the service and its in-memory fake, for every rule listed under seam 1 of the spec's "Testing Decisions"
- [ ] "A Re-check is needed" looks at active Applications with a readable CV only, and reads no CV text
- [ ] The number of queries is fixed per board, and a Job without Applications makes none of the new ones. The totals still come with it
- [ ] Any raw SQL, and each repository read whose filter a fake can't prove, is run once read-only or on a scratch database
- [ ] `.claude/rules/api/pipeline.md` is updated
