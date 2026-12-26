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

- [ ] Every row above, with a valid body, so a 400 can't hide a missing check
- [ ] A refused call changes nothing, checked by reading as the owner
- [ ] A changing route that isn't in the table fails the test. It uses the route list of ticket 03
- [ ] Seen failing for the right reason: one `authorize` call removed
- [ ] A result that differs from the table is reported to the owner, not written into the expected results

## Comments
