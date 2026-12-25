# overview

Paths below are shortened: `overview/` is `apps/api/src/overview/`, `web/overview/` is `apps/web/components/dashboard/overview/`, `[slug]/` is `apps/web/app/(dashboard)/dashboard/[companySlug]/`. Statement counts are from `baseline.json` (`company-1`) and include the 2 every request pays (session, membership).

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Overview, full page load | 3: `/users/me`, `/companies`, `/overview` | owner 1 + 2 + 8, interviewer 1 + 2 + 8 | none | The layout and the page share one `/companies` read (`apps/web/lib/dal.ts:96,120`). `/overview` starts only after `/companies` has answered (`apps/web/components/dashboard/company-page.tsx:40`, `[slug]/page.tsx:69`) |
| Overview, reached by a link | 2: `/companies`, `/overview` | 2 + 8 | none | The layout is kept; the page asks `/companies` again. Candidate 1 |
| Overview, browser Back from a candidate | 3 | as a full load | none | `router.refresh()` (`web/overview/refresh-when-shown-again.tsx:20`) renders the layout again too. Candidate 2 |
| Show all, reached by a link | 2: `/companies`, `/overview/new-applications` | 2 + 5 (owner), 2 + 4 (interviewer) | none | Only `company.slug` is used, which the URL already holds (`[slug]/new-applications/page.tsx:21,28,37`). Candidate 1 |
| Show all, browser Back from a candidate | 3 | 1 + 2 + 5 | none | Candidate 2. Rows added by "Load more" are dropped (`web/overview/all-new-applications.tsx:43`), as documented in `web.md` |
| "Load more" | 1 | 5 | none | `apps/web/app/actions/overview.ts:45`; revalidates nothing, so no page render |
| "Mark all as seen" (either page) | 4: the POST, then 3 for the render `refresh()` asks for | 2 plus the update, then a full load | none | `apps/web/app/actions/overview.ts:35`. Repeating the write is harmless. Candidate 2 |
| `GET overview`, owner | - | 8: session, membership, open Jobs, then side by side the New list, its events, its capped count, and the drafts with their count | none | `overview/overview.service.ts:89-105`. 352 rows, 0.3 ms in the database |
| `GET overview`, interviewer | - | 8, one after another: ..., New list, count, interview Stages, waiting list, its count | none | `overview/overview.service.ts:108-116,206-229`. 768 rows, 0.5 ms. Only the Stage lookup could start earlier (one round trip), below the bar |
| `GET overview/new-applications` | - | 5 / 4 | none | `overview/overview.service.ts:148-168`. 118 rows, 0.2 ms |
| `POST overview/seen-all` | - | 2 plus one conditional update of the caller's own membership | none | `overview/overview.repository.ts:51-61` |

There are no background jobs, timers, storage calls or in-memory state in this unit.

Checked and left alone:

- **Unseen query for a Member who opens every Application one by one and never uses "Mark all as seen".** It walks all of the company's Applications since they joined. Measured in a rolled-back transaction with all 6,001 `company-1` Applications viewed: 2,577 view lookups, 9,462 buffers, 7 ms. It starts to matter at tens of thousands of Applications in one company.
- **`application_views` has no clean-up.** It holds at most one row per Member and Application and goes with either of them, so it grows only as fast as the Applications themselves.
- **A company with no open Job, or an interviewer with an empty New list, sends an empty `IN` / `NOT IN` list.** Run through the installed ORM against the audit database: `in([])` gives no rows and `notIn([])` gives all rows, with no error.
- **Plans.** No statement of these routes reads rows of another company beyond single rows by primary key.

For A-20 (already open, not raised again): the fix proposed in the ledger leaves a small gap. `submitted_at` is the start of the submit's transaction (`now()` default, `contract.prisma:222`; transaction at `apps/api/src/applications/applications.repository.ts:240`). An Application whose submit began before the list was read and committed after it is older than the "read" time, so it would still be marked as seen without ever being listed. `submitted_at` also comes from the database clock and the mark from the API's (`overview/overview.service.ts:244`). Storing a time a few seconds before the read would close both. Traced, not reproduced.

## Candidates

### Opening the overview or Show all by a link asks for the company list first, which Show all does not need
- Where: `apps/web/app/(dashboard)/dashboard/[companySlug]/new-applications/page.tsx:13-21`, `apps/web/app/(dashboard)/dashboard/[companySlug]/page.tsx:20-60`, `apps/web/components/dashboard/company-page.tsx:39-40`, `apps/web/lib/dal.ts:96-126,700-712,739-750`
- Claim: every time a Member reaches one of these pages by a link, the server calls `GET /api/companies`, waits, and only then calls the page's own endpoint, whose guard reads the same company and membership again. Show all uses nothing from the first answer but the slug, which is in the URL.
- Evidence: Traced.
  - Page to `CompanyPage` to `getCompany` to `getMyCompanies` to `apiFetch('/api/companies')`. The layout's copy cannot be reused, because the layout is not rendered on a link navigation and Next.js "does not store it in a server cache across requests" (`apps/web/node_modules/next/dist/docs/app/api-reference/directives/use-cache-private.md`).
  - `getNewApplications` already turns a 401 into the sign-in redirect and a 404 (not a member) into the not-found page (`dal.ts:702-707`), so the membership check is not lost.
  - `/companies` costs 2 statements and 2 to 3 ms in the API on the audit database. The network time between the web server and the API was not measured.
- Change:
  - Show all, one file: await `params` inside a `<Suspense>` with the same skeleton and call `getNewApplications(companySlug)` directly. 2 requests become 1 on a link navigation. A full load keeps its 3 (the layout still reads the list), but the two calls run side by side instead of in a row.
  - Overview, optional and larger: it needs the company's name, role, logo and brand color, so `GET overview` would have to return them. That also saves 1 request per visit, on the most visited page. The price is that the title and the branding card wait for the overview read, and the role-shaped skeleton goes.

### Coming back to the overview, or "Mark all as seen", reloads the whole dashboard to update one list
- Where: `apps/web/components/dashboard/overview/refresh-when-shown-again.tsx:20`, `apps/web/app/actions/overview.ts:35`, used by `[companySlug]/page.tsx:94` and `[companySlug]/new-applications/page.tsx:40`; the extra reads are in `apps/web/app/(dashboard)/layout.tsx:63,67,72`
- Claim: a Member who works through New applications opens one, goes back, and opens the next; each browser Back sends 3 API requests (`/users/me`, `/companies` and the list) where only the list can have changed. "Mark all as seen" sends 4 where 2 would do.
- Evidence: Traced.
  - Back shows a payload that is already in the `shown` set, so the Effect calls `router.refresh()`.
  - Next.js models that as a navigation where "any existing dynamic data (including in shared layouts) is re-fetched" (`apps/web/node_modules/next/dist/client/components/router-reducer/reducers/refresh-reducer.js`, `refreshDynamicData`). The layout therefore runs `getCurrentUser` and `getMyCompanies` again, and private caches keep nothing on the server between requests.
  - `refresh()` in the action takes the same `RefreshAll` path (`server-action-reducer.js:306`).
  - Not counted on a running build. Counting the API's requests during one Back would confirm the 3.
- Change: read only the list again, through a Server Action that revalidates nothing, as `loadNewApplications` already does, and keep the result in client state.
  - Show all: make that action's `after` optional and let `AllNewApplications` replace its first page.
  - Overview: a `loadOverview` action and a small client component that holds the overview and renders the sections, which are already client components.
  - "Mark all as seen" returns the fresh list in the same action.
  - Saves 2 requests per return and 2 per "Mark all as seen"; ten Applications opened from the overview is 20 fewer.
  - Costs and risks: a medium change. The state must give way when the server sends a new payload (the pattern at `all-new-applications.tsx:43`). `refresh()` also clears the pages kept for Back, so without it an old list can show for a moment before the new one arrives. A changed company name or role no longer appears on Back.

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/overview/dto/new-applications-query.dto.ts` | in full | nothing |
| `apps/api/src/overview/overview.controller.ts` | in full | nothing |
| `apps/api/src/overview/overview.module.ts` | in full | nothing |
| `apps/api/src/overview/overview.repository.ts` | in full | nothing |
| `apps/api/src/overview/overview.service.ts` | in full | nothing new (note on A-20) |
| `apps/api/src/overview/overview.ts` | in full | nothing |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/new-applications/page.tsx` | in full | Opening the overview or Show all by a link asks for the company list first, which Show all does not need; Coming back to the overview, or "Mark all as seen", reloads the whole dashboard to update one list |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/page.tsx` | in full | Opening the overview or Show all by a link asks for the company list first, which Show all does not need; Coming back to the overview, or "Mark all as seen", reloads the whole dashboard to update one list |
| `apps/web/app/actions/overview.ts` | in full | Coming back to the overview, or "Mark all as seen", reloads the whole dashboard to update one list |
| `apps/web/components/dashboard/overview/all-new-applications.tsx` | in full | nothing by itself; part of the change for the "Coming back" candidate |
| `apps/web/components/dashboard/overview/mark-all-seen-button.tsx` | in full | nothing by itself; calls the action in the "Coming back" candidate |
| `apps/web/components/dashboard/overview/refresh-when-shown-again.tsx` | in full | Coming back to the overview, or "Mark all as seen", reloads the whole dashboard to update one list |
