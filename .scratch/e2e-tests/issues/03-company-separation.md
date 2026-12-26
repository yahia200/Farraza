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

- [ ] The number of routes found is checked against a minimum, so a broken reader can't pass with none
- [ ] No route is skipped silently: one that can't be called is listed with its reason
- [ ] After the wrong calls, B's data is unchanged when B reads it
- [ ] Seen failing for the right reason: the guard removed from one controller, and one `companyId` dropped from one query
- [ ] Any route that answers something else is reported to the owner, not written into the expected results

## Comments
