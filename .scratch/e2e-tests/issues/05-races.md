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

**Status:** resolved

- [x] Every row, repeated 10 times with fresh data
- [x] No answer in the 500s, in any row
- [x] Seen failing for the right reason: the condition removed from the Move's `UPDATE`, with `fromStageId` left out of both calls. The service's own check would otherwise hide it
- [x] The time the whole file takes is recorded; it should stay under a minute

## Comments

**Checked on 2026-12-26.** Tests: `apps/e2e/tests/races.spec.ts`, tag `@races`. The first two boxes stay open: two rows give a 500.

**Two rows give a wrong answer.** The tests expect what the table says, so they fail. They are the last two commits of the ticket's branch, not part of the green suite. The app was not changed.

| Row | Answers | How often | Cause |
|---|---|---|---|
| Sign up with the same email | 201 and **500** instead of 409. One account is made, and its password works | 110 of 110 races | `register()` looks for the email, then hashes the password, then inserts. Nothing catches the unique violation on `users_email_key`: `apps/api/src/auth/credentials.service.ts:33` |
| Start a Re-check, when an earlier run has finished | 202 and **500**. One run still happens, with the right result | 2 of 110 races | Both calls read the finished run and both remove it. BullMQ throws when it is already gone ("could not be removed because it is locked by another worker"): `apps/api/src/recheck/recheck.service.ts:86` |

The first Re-check of a Job is in the green suite: 110 of 110 races gave 202 twice and one run.

**The two calls really overlap.** For one run each, the API wrote down when a request arrived and when it was answered (`http.server.request.start` and `http.server.response.finish`, https://nodejs.org/api/diagnostics_channel.html). In every race the second call arrived before the first was answered, mostly within 1 ms. The exception is the Company name, where the trace also holds the Companies that other tests were making. There, and in the other rows, the broken builds below show it: they went wrong in 10 of 10 races, which needs both calls past the first check.

**Seen failing.** The protection was removed from the built API (`apps/api/dist`), then put back.

| Row | Removed | Seen |
|---|---|---|
| Move | `stageId` from the `UPDATE`'s condition | 200 twice and two Moves, 10 of 10, with `fromStageId` and without. With the condition back and `fromStageId` left out: 200 and 409, 10 of 10 |
| Open, close, publish | The status condition, the `publishedAt` condition | 200 twice, 10 of 10 |
| Draft, same email, Member, Company name | The catch of the unique violation | 500, 10 of 10 |
| Same file | The file's `pending` and "belongs to nobody" conditions | Refused as a repeated Application instead of for the file, 10 of 10. The unique index on the CV text still kept it to one Application |
| Rating | The upsert, made a plain insert | 200 and 409, 10 of 10 |
| First Re-check | The fixed job id | No last run and three CVs still to check, 10 of 10 |

**Time.** The green tests take 11.5 s with six workers and 17 s with one, server start included. Repeated ten times (100 races a row): 110 passed in 63 s.

**Both bugs fixed on 2026-12-26**, on the owner's word ("fix the bugs"), and both tests are in the suite now.

- Sign-up: `UsersRepository.create` answers null when the email is taken, as `createWithIdentity` does, and `register()` turns that into its 409. 150 races, none wrong.
- Re-check: `queue.remove(id)` instead of `existing.remove()`. It answers 0, without an error, when the run is already gone (`apps/api/node_modules/bullmq/dist/esm/classes/queue.d.ts`). 550 races, none wrong.

Each has a unit test that failed first. The fake queue in `recheck.service.spec.ts` now throws where BullMQ does; before, its `remove()` never failed, which hid the bug.
