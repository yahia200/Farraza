# 04: Each role can do only what it may

**What to build:** API tests with an owner, an admin, a recruiter and an interviewer calling every route that changes something. Story 9.

Expected results, read from the policies on 26 December 2026 (`company.policy.ts`, `job.policy.ts`, `application.policy.ts`, `packages/shared/src/members.ts`):

| Action | Owner | Admin | Recruiter | Interviewer |
|---|---|---|---|---|
| Company name, color, logo | Yes | Yes | 403 | 403 |
| Create, edit, open, close a Job | Yes | Yes | Yes | 403 |
| Save and publish a form | Yes | Yes | Yes | 403 |
| Highlighted questions, Criteria, Screening rules, Requirements | Yes | Yes | Yes | 403 |
| Start a Re-check | Yes | Yes | Yes | 403 |
| Move | Yes | Yes | Yes | 403 |
| Note, own Rating, mark as seen | Yes | Yes | Yes | Yes |

Members:

- You add, change and remove only people ranked below you, and give only roles below your own. Recruiter and interviewer rank the same.
- Anyone may leave, except an owner. An owner is never removed or changed.
- Adding an email without an account answers 404; adding a Member again answers 409.
- A removed Member gets 404 on their next call.

What an interviewer reads is narrower too: no Unfinished drafts, no choices for the Highlighted questions picker, and no auto-rejected Applications under New applications.

**Blocked by:** 03

**Status:** ready-for-agent

- [x] Every row above, with a valid body, so a 400 can't hide a missing check
- [x] A refused call changes nothing, checked by reading as the owner
- [x] A changing route that isn't in the table fails the test. It uses the route list of ticket 03
- [x] Seen failing for the right reason: one `authorize` call removed
- [x] A result that differs from the table is reported to the owner, not written into the expected results

## Comments

**Done on 26 December 2026.** The tests are in `apps/e2e/tests/roles.spec.ts` (tag `@roles`). **No result differs from the table.** The API has 31 changing routes: 18 are in the table, 3 are the Member routes, and 10 are outside a Company, where nobody has a role. A new one fails the test until someone puts it in one of those lists.

**How "changes nothing" is checked.** Before and after each call the test reads every reading route, as the owner and as the caller. An allowed call must change something there. Otherwise a refused call could look harmless only because its change can't be seen.

**What was broken to see each test fail** (each restored afterwards)

| Broken | Seen |
|---|---|
| Every `authorize` call removed from the Company, Job, form, Pipeline and Re-check services | The 14 tests of a route that an interviewer may not use: 2xx instead of 403. The note and Rating tests stay green, because every role may do those |
| `authorize` moved after the write in `saveRatingCriteria` | 403 as expected, but "the refused call of the interviewer changed something" |
| Recruiter taken out of `ApplicationPolicy.move` | Move test: 403 for the recruiter |
| "Mark all as seen" does nothing | "The call of the interviewer changed nothing" |
| A new `POST` route in `OverviewController` | The list test names it |
| `outranks` allows the same rank | All four Member tests: an admin adds an admin, a recruiter adds a recruiter, the owner changes their own role |
| `canChangeRole` ignores the new role, then ignores the current one | An admin makes a recruiter an admin; an admin changes another admin |
| `canRemoveMember` allows removing an owner | The owner test and the leaving test: 204 |
| Removing a Member does nothing | "The admin after leaving": 200 instead of 404 |
| No 409 for a Member added again; 409 instead of 404 for an unknown email | The test of those two answers |
| Drafts, picker choices and auto-rejected Applications given to everyone | The interviewer test shows all three |

**Giving the owner's role** answers 400 for everyone, because the body allows only admin, recruiter and interviewer. So the tests can't show what the policy would say to it.

**Time:** the 26 tests take 12 to 20 s. These and the 5 of ticket 03, 10 times each: 310 passed in 2.7 minutes.

**For later tickets:** `support/valid-bodies.ts` now has a body for every company route that takes one, and `validBody` has to be awaited. `ApiClient` sends a `FormData` as multipart. `readEverything(person, ids)` in `support/company-state.ts` moved there from the ticket 03 tests.
