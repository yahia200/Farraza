# 03: Nobody reaches another Company's data

**What to build:** API tests that call every route as the wrong person. Story 8.

- **Route list from the code.** Read `@Controller` and the method decorators of every `*.controller.ts`, as the audit's `measure.mjs` does for GET routes, but for every method. A new route is then tested without anyone remembering it.
- **A signed-out visitor** gets 401 on every route that isn't public. The public routes are a written list, so a new public route fails the test until someone adds it on purpose.
- **A User outside the Company** gets 404 on every route under `companies/:companySlug`, with real ids. `CompanyMemberGuard` answers before the body is checked, so no valid body is needed.
- **A Member of A with B's ids** gets 404: B's Job address, and B's Application, file and Member ids used under A's own address. This is the case the guard can't catch. One exception, by design: B's Application id in `overview/new-applications?after=` gives an empty page, not 404 (`.claude/rules/api.md`, "All New applications").
- **Uploads:** a file uploaded for one Job can't be attached to an Application for another.

Built with it: the data helper that makes a Company, Members of each role, a Job with a published form, and Applications, all through the API. Tickets 04 to 12 use it.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] The number of routes found is checked against a minimum, so a broken reader can't pass with none
- [x] No route is skipped silently: one that can't be called is listed with its reason
- [x] After the wrong calls, B's data is unchanged when B reads it
- [x] Seen failing for the right reason: the guard removed from one controller, and one `companyId` dropped from one query
- [x] Any route that answers something else is reported to the owner, not written into the expected results

## Comments

**Done on 26 December 2026.** The tests are in `apps/e2e/tests/company-separation.spec.ts` (tag `@separation`). They found no route that answers something else than expected. All 52 routes were called.

**Listed by hand, on purpose**

- 13 public routes. `POST /auth/sign-out` is marked public in the code too, but answers 401 without a session, so it isn't in the list.
- 10 company routes with no id after the Company's own, so there is nothing of B to put in their address. A new one fails the test until someone has checked that it takes no such id in its query or body. They are still called by the outsider and by the signed-out visitor.

**What was broken to see each test fail** (each restored afterwards)

| Broken | Seen |
|---|---|
| `@Public()` on `GET /users/me` | Signed-out test: names that route |
| `CompanyMemberGuard` removed from `OverviewController` | Outsider test: its three routes, with 500. Nothing leaks, because the handlers need what the guard sets |
| The guard's membership lookup without the User | Outsider test: 33 of the 34 company routes, with a 2xx, 400 or 409 instead of 404. "Mark all as seen" stays 404, because it writes to the caller's own membership |
| `companyId` dropped from `JobsRepository.findBySlug` | Swap test: 17 calls with B's Job address, most of them 200 |
| `companyId` dropped from `MembershipsRepository.findMember` | Swap test: changing and removing B's Member, 409 |
| `companyId` and `jobId` dropped from `PipelineRepository.findStageOf` | Swap test: a note on B's Application, 201 |
| The Company condition dropped from the `after` query of New applications | A's own Application appears on the page after B's |
| Company and Job conditions dropped from both file queries of a submit | Upload test: 201 instead of 409 |
| A note added to B's Application during the wrong calls (in the test) | "B's data is unchanged" fails and shows the note |
| The reader's file pattern matches nothing | "Only 0 routes were found" |

**What these tests can't see.** Most Application queries filter by Company **and** Job. With only `companyId` dropped from one of those, the Job still keeps B out, so every answer stays right and the tests stay green.

B's Stage id in a Move is not covered here. By reading the code it gives 400 ("That stage is not part of this job.").

**Helpers for later tickets:** `support/data.ts` (Company, Members, Job, Applications), `support/api.ts` (one person's calls, and their cookies for a browser), `support/routes.ts` (route list) and `support/valid-bodies.ts` (accepted bodies, 10 routes so far). `tests/data.spec.ts` checks that a Member made this way is signed in in a browser.

**Time:** these 5 tests and the browser one, 10 times each: 60 passed in 22 s.
