# overview

Read at 9b6fb48. Statement counts marked M come from `baseline.json` (`company-1`, about 30 times normal size). The rest is counted by reading the code. "2 for access" means the session lookup and the membership lookup (`company-member.guard.ts`).

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Overview, full page load | 3: `/users/me`, `/companies`, `/overview` | 1 + 2 + 8 (M, owner and interviewer) | none | Layout: `apps/web/app/(dashboard)/layout.tsx` (`CompanySwitcherSlot`, `NavUserSlot`). Page: `[companySlug]/page.tsx:34` through `CompanyPage`, then `:69`. `getMyCompanies` is shared by the layout and the page within one render |
| Overview, opened by a link inside the dashboard | 2: `/companies`, `/overview` | 2 + 8 | none | The shared layout is not fetched again |
| `GET overview`, owner | - | 8 (M): 2 for access, open Jobs, drafts, draft count, 5 New rows, their `auto_rejected` events, count up to 100 | none | `overview.service.ts:84-142`. The counts run only when a list is full (`:47-54`) |
| `GET overview`, interviewer | - | 8 (M): 2 for access, open Jobs, 5 New rows, count, interview Stages, 5 waiting rows, their count | none | `overview.service.ts:108-116`, `:206-229` |
| "Show all", full page load | 3: `/users/me`, `/companies`, `/overview/new-applications` | 1 + 2 + 5 (M, owner) or 4 (M, interviewer) | none | `new-applications/page.tsx:21`; 2 requests when opened by a link |
| "Load more" | 1 | 4 or 5 | none | `all-new-applications.tsx:52`, `actions/overview.ts:46`. It revalidates nothing; the button is disabled while it runs |
| "Mark all as seen" | 4: the POST, then the 3 of the page | 3 for the POST (2 for access, 1 update), then the page's | none | `actions/overview.ts:23`, `:35`; `overview.repository.ts:129-139`. One update, so a double click is harmless |
| Browser back to the overview or "Show all" | 3, the same as a full load | as a full load | none | `refresh-when-shown-again.tsx:20`. See the candidate |

There are no background jobs, storage calls or embedder calls in this unit.

## Candidates

### Going back to the overview also asks the API who is signed in
- Where: `apps/web/components/dashboard/overview/refresh-when-shown-again.tsx:20`, used at `apps/web/app/(dashboard)/dashboard/[companySlug]/page.tsx:94` and `.../new-applications/page.tsx:40`
- Claim: Each time a Member opens a candidate from New applications and presses the browser's Back, `router.refresh()` renders the whole route again, dashboard layout included, so the API gets 3 requests. A link to the same page costs 2, because the layout is kept; the extra one is `GET /users/me`.
- Evidence: Traced.
  1. Back shows the kept page with the same `payload` object, the Effect runs again and calls `router.refresh()` (`refresh-when-shown-again.tsx:19-22`).
  2. Next's refresh fetches all existing dynamic data again, "including in shared layouts", and clears the client's segment cache first (`apps/web/node_modules/next/dist/client/components/router-reducer/reducers/refresh-reducer.js`).
  3. The layout calls `getCurrentUser()` and `getMyCompanies()`. `'use cache: private'` keeps nothing on the server between production requests (`apps/web/node_modules/next/dist/docs/app/api-reference/directives/use-cache-private.md`), so both reach the API. The page adds `getOverview()` or `getNewApplications()`.
  4. A navigation to the URL already open fetches only the page segments: `isLeafSegment && isSamePageNavigation` in `apps/web/node_modules/next/dist/client/components/render-tree.js:245-246`. A dynamic page is not reused there, because `staleTimes.dynamic` defaults to 0 (`docs/app/api-reference/config/next-config-js/staleTimes.md`) and `next.config.ts` does not set it.
  - The 3 requests of a full load were measured on a production build in `.scratch/row-reads/report.md`. The count on Back was not observed in a browser.
- Change: in `RefreshWhenShownAgain`, replace `router.refresh()` with `router.replace(<the current URL>, { scroll: false })`. 3 requests become 2 on both pages.
  - Cost: one line and its comment. The sidebar's name, company list and verify-email reminder no longer refresh on Back, as with any link today.
  - Risk: this relies on how Next treats a same-URL navigation, so check it once in a browser on a production build: the list updates, scroll stays, Forward still works, and the API log shows 2 requests.

## Checked and left alone

- **A-20 (already open), a detail for its fix.** `submitted_at` defaults to `now()`, which in Postgres is the start of the transaction, and the submit inserts it in a transaction with several more statements (`applications.repository.ts:238-353`). An Application whose submit began before the list was read but committed after it would still be hidden by "the time the list was read". Storing a time a few seconds earlier closes that gap. Reasoned from the code, not reproduced.
- **A-21 (already open)** covers every read here that throws, including one failed section of `Promise.all` in `overview.service.ts:94`.
- **Count and "Load more" for a Member who never marks all as seen.** Run on the audit database for a member of `company-1` with 3,983 views and a 400-day window: the count read 162 index rows in 0.4 ms; page 2 read 84 rows in 17 ms with a cold cache. Later pages also walk past the rows already shown, which matters only after thousands of unseen Applications.
- **No open Job.** The list of open Job ids is then empty. The ORM writes `FALSE` for an empty `IN` and `TRUE` for an empty `NOT IN` (`descriptor-meta-Bayi3JHD-gfLOR7VQ.mjs:359-362` in `@prisma/orm-target-postgres`), so nothing fails.
- **Statements one after another in `GET overview`.** Each waits for a result it needs, except the events and the count, and the interview Stages. Running those side by side saves one or two database round trips.
- **`/companies` before `/overview`.** The page waits for the company before asking for the overview (`page.tsx:34`, `:59`). Starting both together would save one API round trip. How long that is in production was not measured, so it is not a candidate.
- **`application_views` rows older than "mark all as seen"** are never read again and never deleted. There is at most one per Member and Application, removed with either, so they grow no faster than the Applications.
- **"Show all" goes back to its first page after Back.** Written down as intended in `.claude/rules/web.md`.

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/overview/dto/new-applications-query.dto.ts` | in full | nothing |
| `apps/api/src/overview/overview.controller.ts` | in full | nothing |
| `apps/api/src/overview/overview.module.ts` | in full | nothing |
| `apps/api/src/overview/overview.repository.ts` | in full | nothing |
| `apps/api/src/overview/overview.service.ts` | in full | nothing new (A-20 is here) |
| `apps/api/src/overview/overview.ts` | in full | nothing |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/new-applications/page.tsx` | in full | Going back to the overview also asks the API who is signed in |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/page.tsx` | in full | Going back to the overview also asks the API who is signed in |
| `apps/web/app/actions/overview.ts` | in full | nothing |
| `apps/web/components/dashboard/overview/all-new-applications.tsx` | in full | nothing |
| `apps/web/components/dashboard/overview/mark-all-seen-button.tsx` | in full | nothing |
| `apps/web/components/dashboard/overview/refresh-when-shown-again.tsx` | in full | Going back to the overview also asks the API who is signed in |
