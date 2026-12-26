# 05: Two calls at once end in one clear result

**What to build:** API tests that send two calls together, on real Postgres. The conditional writes and unique indexes behind these have only been tested on fakes. Story 10.

| Two calls together | Expected |
|---|---|
| Move one Application to two Stages, both with the same `fromStageId` | One 200, one 409. One Move in the activity, and the Stage matches it |
| Open the same Job | One 200, one 409 |
| Close the same Job | One 200, one 409 |
| Publish the same draft | One 200, one 409. One new version |
| Start a draft after a publish | One draft. Each answer is 200 or 409 |
| Submit with the same email | One success, one 409 "You've already applied for this job." One Application |
| Submit two Applications with the same uploaded file | One success. The file belongs to one Application |
| Add the same Member | One success, one 409 |
| Save your own Rating | One Rating, with one of the two values |
| Create two Companies with the same name | Two addresses, or one 409. Never one Company with two owners |
| Sign up with the same email | One success, one 409 |
| Start a Re-check | One run |

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] Every row, repeated 10 times with fresh data
- [ ] No answer in the 500s, in any row
- [ ] Seen failing for the right reason: the condition removed from the Move's `UPDATE`, with `fromStageId` left out of both calls. The service's own check would otherwise hide it
- [ ] The time the whole file takes is recorded; it should stay under a minute

## Comments
