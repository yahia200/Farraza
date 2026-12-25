# 07: Open an Application with one request less

**What to build:** The Application detail carries the viewing User's id, so the web app no longer asks for the current user to find the viewer's own Rating. Spec story 26.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Opening an Application makes one API request fewer
- [x] The viewer's own Rating is still recognised
- [x] The detail tests cover the viewer id

## Comments

- The detail response's new field is `viewerId` (`ApplicationDetail` in `apps/api/src/pipeline/pipeline.ts`), set from `membership.userId`, which `CompanyMemberGuard` already puts on the request: no extra query and no `@CurrentUser()` added to the route. Docs: `.claude/rules/api.md`, "Auth, tenancy, and authorization" (the `Membership` shape).
- It sits in the detail payload beside `ratings`, as the spec says; `getApplication` (`apps/web/lib/dal.ts`) maps it field by field like the rest, inside the same `'use cache: private'` entry (`apps/web/node_modules/next/dist/docs/app/api-reference/directives/use-cache-private.md`), so it is cached per viewer.
- "One request fewer" is read from the code: `CandidateDetail` no longer calls `getCurrentUser()` (`GET /api/users/me`). When the dashboard layout had already read the current user in the same render, the private cache would have served it, so the saving is for renders where the layout is not rendered again, such as opening a candidate from the list. Not measured in a browser.
- A signed-out request still redirects to `/sign-in`: `getApplication` does that on 401.
- Test: `apps/api/src/pipeline/pipeline.detail.spec.ts` checks `viewerId` for all four roles. The web app has no tests.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- Opening an Application from the list made no `users/me` request.
- Fixed while finishing: the API did not compile, because the repository's `ApplicationDetailRow` inherited `viewerId` from `ApplicationDetail`. It is now left out there; the service adds it.
