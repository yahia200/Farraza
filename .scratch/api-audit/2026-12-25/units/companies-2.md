# companies

Paths are from the repo root. `web/` = `apps/web/`, `api/` = `apps/api/src/`. Statement counts for GET routes are from `baseline.json`; counts for writes, and API request counts per page or action, are read from the code, not observed. Every API request includes 1 statement for the session.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| App shell, full load of any dashboard page | 2: `/users/me`, `/companies`, in parallel | 1 + 2 | - | `web/app/(dashboard)/layout.tsx:63,67,72`. The two `getCurrentUser()` calls and the page's `getCompany()` share one result inside a render (`use-cache-private.md`) |
| App shell, link click | 0 for the layout; each company page asks for `/companies` again | 2 | - | `web/components/dashboard/company-page.tsx:40` -> `web/lib/dal.ts:120-121` |
| `/dashboard` | 2, then the redirect target's own reads (`/companies` again) | 3 + target | - | `web/app/(dashboard)/dashboard/page.tsx:16-17` |
| `/dashboard/settings` | full load 2; link click 1 (`/users/me`) | 1 to 3 | - | `web/app/(dashboard)/dashboard/settings/page.tsx:60` |
| Members page, full load | 3 | 1 + 2 + 3 | - | `web/app/(dashboard)/dashboard/[companySlug]/members/page.tsx:29` |
| Members page, link click | 3 in two steps: `/companies`, then `/members` and `/users/me` | 6 | - | same, after `company-page.tsx:40` |
| Company settings page | full load 2, link click 1 | 3 or 2 | - | `web/app/(dashboard)/dashboard/[companySlug]/settings/page.tsx:19` |
| `/companies/new` | shell only | 3 | - | `web/app/(dashboard)/companies/new/page.tsx` |
| `/onboarding` | 2, in parallel | 3 | - | `web/app/(onboarding)/onboarding/page.tsx:29` |
| `createCompany`, `addCompany` | 1 write, then the page is rendered again | session, slug check, BEGIN, 2 inserts, COMMIT | - | `web/app/actions/companies.ts:47,60`; `api/companies/companies.service.ts:34-37`; `companies.repository.ts:33-46` |
| `checkMembership` | 1, then `/dashboard` when there is a company | 2 + target | - | `web/app/actions/companies.ts:71,84-85` |
| Save settings, no new file | 1 PATCH + 2 shell reads | 3 + 3 | storage DELETE if an upload ends (awaited) | `web/app/actions/companies.ts:105,118`; `api/companies/companies.service.ts:59-76` |
| Save settings with a new file | PUT + 2 reads, then PATCH + 2 reads = 6 | 3 + 3 + 3 + 3 | storage PUT | `web/components/dashboard/logo-form.ts:94,98`; `companies.service.ts:82-94` |
| `addMember` | 1 POST + 3 reads (page rendered again) | 4 (session, membership, user by email, insert) + 6 | - | `web/app/actions/members.ts:39,56`; `api/companies/memberships/members.service.ts:23-43` |
| `changeMemberRole`, `removeMember` | 1 + 3 reads | 4 (session, membership, target, conditional write) + 6 | - | `web/app/actions/members.ts:72,93`; `members.service.ts:45-74` |
| `GET /companies/:companySlug` | not called by the web app | 2 | - | `api/companies/company.controller.ts:18-22` |

There are no background jobs in this unit.

## Candidates

### 1. Saving the company form writes back a stale name and brand color

- Where: `web/components/dashboard/logo-form.ts:98-102` (always sends `name` and `brandColor`); `web/components/dashboard/company-settings-form.tsx:28-35,43` (defaults read once, at mount); `web/components/dashboard/branding-card.tsx` `BrandingBody.onSubmit` (sends `name: company.name`, which that form never edits); `web/app/(dashboard)/dashboard/[companySlug]/settings/page.tsx:23` (key is only `company.id`); `api/companies/companies.repository.ts:87-93` (unconditional update).
- Claim: every save sends the name and color the form loaded with, so changing one silently undoes a newer change to the other. It needs two managers, or just one person moving between Overview and Settings, and the lost color also disappears from the public apply pages.
- Evidence: Traced, not reproduced in a browser. One person:
  1. The company has no color. Open Settings: the form's defaults are `brandColor: ''`.
  2. Click Overview, press "Brand it", save a color. PATCH stores it.
  3. Click Settings. Next.js kept that page mounted and hidden (up to 3 routes, "Activity preserves form input values": `apps/web/node_modules/next/dist/docs/app/guides/preserving-ui-state.md`). The refreshed `company` prop does not reach the form: React Hook Form re-reads only `values` on a re-render, not `defaultValues` (`apps/web/node_modules/react-hook-form/dist/index.esm.mjs:4216-4232`). The field still says "Pick a color".
  4. Change the name, save. `brandColor: values.brandColor || null` sends `null`, and the API clears the color.
  Two people: A has Overview open, B renames the company, A saves a color, and the card sends the old name.
  The logo is already protected from exactly this (`planLogoSave`, `packages/shared/src/company-logo.ts:69-75`); name and color are not.
- Change: send only the fields that differ from what the form loaded, as `planLogoSave` does, and drop `name` from the branding card. The API already treats a missing key as "unchanged". Small. Also skip the PATCH when only a file was picked, which saves 3 of the 6 requests of that save. Left over: two people changing the same field still means the last one wins. Settings would also still show the old color until reloaded, unless the form is re-seeded when `company` changes and it is not dirty.

### 2. Removing a logo while another is uploaded can delete the new file

- Where: `api/companies/companies.service.ts:70-74` (update the row, then delete the object) and `:90-91` (put the object, then update the row); one fixed key, `packages/shared/src/company-logo.ts:39-41`.
- Claim: if an upload finishes between a removal's database update and its storage delete, the delete removes the new image. The row then says a logo is uploaded, but the file is gone, so the sidebar and every public page fall back to initials until someone uploads again.
- Evidence: Measured on the compiled `CompaniesService` with an in-memory repository and bucket whose delete is slow. Order: removal updates the row, upload puts and updates, delete lands. Result: `row says uploaded: 2026-12-25T10:11:22Z | object in bucket: undefined`. In production it needs two managers at the same moment, or one who reloads during a slow delete and uploads again. The S3 client sets no request timeout (`api/storage/storage.service.ts:35-50`; the default is 0, none: `@smithy/types` `httpHandlerInitialization.d.ts`), so the window is as long as the delete takes. ADR-0009 accepts "object overwritten before the update" and "a failed delete leaves the object"; it does not mention this order.
- Change: put the upload time in the key (`<companyId>/logo/<ms>`), and have each write delete only the key it replaced. That closes the race. Costs: an ADR-0009 change, one more delete per replacement, and existing objects at the old key need a fallback or a copy. Rare, so it can wait for the next change to logos.

### 3. A dropped call replaces the whole page, or shows nothing at all

- Where: no `catch` in `web/components/dashboard/members/member-actions.tsx:65-72,76-85` (role change, remove, leave), `web/components/dashboard/nav-user.tsx:67` (sign out), `web/components/onboarding/onboarding-choice.tsx:87` (create company) and `:135` ("Check again"), `web/components/dashboard/add-company-wizard.tsx:74` (step 1), `web/components/dashboard/members/add-member-dialog.tsx:55`.
- Claim: a Server Action returns API error answers, but throws when the API cannot be reached or the browser's own request drops. In the menus one failed click then replaces the whole dashboard; in the three forms the spinner stops and nothing is said.
- Evidence: Traced. `apiFetch` lets `fetch` reject (`web/lib/api.ts:86`). An error inside `startTransition` goes to the nearest error boundary (`apps/web/node_modules/next/dist/docs/app/getting-started/error-handling.md:376`), and `apps/web/app` has no `error.tsx` or `global-error.tsx`. React Hook Form resets `isSubmitting` and throws the error again (`react-hook-form/dist/index.esm.mjs:3671-3697`), and nothing listens for it. For sign out, the cookie is not cleared either (`web/app/actions/auth.ts`, `signOut`: the API call comes first). The same app already catches this in `company-settings-form.tsx:52`, step 2 of the wizard (`:140`), `candidate-move.tsx`, `pipeline-board.tsx` and `rating-control.tsx`.
  Related to A-21, but separate: A-21 is about reads, and an `error.tsx` would still replace the page for a failed role change and would not help the three forms.
- Change: the same `try/catch` with a toast or form message in these six places. For sign out, clear the cookie even when the call fails; the price is a session that stays valid in the database until it expires. Small, no API change.

### 4. Pressing "Create company" again after a lost answer makes a second company that cannot be removed

- Where: `api/companies/companies.service.ts:33-45,105-113`; `web/app/actions/companies.ts:47-63`; the forms in candidate 3.
- Claim: if the company is created but the answer is lost, the form shows nothing (candidate 3), so the owner presses again and gets a second company with the same name. It stays in their company switcher for good.
- Evidence: Traced.
  1. The first request commits the company and the owner's membership (`companies.repository.ts:33-46`), then the connection drops.
  2. The second finds the slug taken, and `availableSlug` answers `acme-1f3a` instead of refusing.
  3. No route deletes a company (`company.controller.ts` has GET, PATCH and PUT only), and an owner cannot leave (`packages/shared/src/members.ts:53-55`).
  How often answers are lost is not known.
- Change: the form makes a UUID once and sends it as the new company's `id`; a repeat with the same id and the same owner returns the existing company. Small to medium (shared schema, service, two forms). Cheaper: fix candidate 3 with a message that says to reload and check first, which makes this unlikely but not impossible.

### 5. A click on Members makes 3 API requests where 1 would do

- Where: `web/components/dashboard/company-page.tsx:40`, `web/app/(dashboard)/dashboard/[companySlug]/members/page.tsx:29,31,41`, `web/lib/dal.ts:120-126,138-154`, `api/companies/memberships/members.controller.ts:17-21`.
- Claim: on a link click the page fetches the company list for the viewer's role, waits, then fetches the members and `/users/me` for the viewer's id. The members route has already looked up both, and its answer already contains the viewer's own row with the role.
- Evidence: Traced. The layout is not rendered again on a link click, and the private cache keeps nothing on the server between requests (`apps/web/node_modules/next/dist/docs/app/api-reference/directives/use-cache-private.md`), so all three go to the API: 6 statements, in two steps one after another. A full load, and the render after a write, save nothing, because the layout asks for the other two anyway.
- Change: `GET .../members` answers `{ viewerId, members }`, as the Application detail does with `viewerId`; the page takes the id and the role from it, and its 404 replaces the membership check. Small: one route, one DAL function, one page. It saves 2 requests per click, on a page a small team opens rarely.
  The Jobs and "New applications" pages also ask for `/companies` on each click, then wait before their own read. Jobs uses it only for the role, and is opened far more often. Returning the viewer's role from that route as well would take a Jobs click from 2 requests to 1. Those pages belong to other units, so check them there before deciding.

## Checked and left alone

- **`/dashboard` asks for `/companies`, then the page it redirects to asks again.** One request per sign-in and per "Dashboard" click on the landing page. Skipping it needs a remembered company in a cookie, with handling for a stale one.
- **"Your first company" has no `ORDER BY`** (`companies.repository.ts:48-52`), so for someone in several companies Postgres picks the order. In a rolled-back test the order depended on the query plan, but an update to the membership did not change it. No data is affected.
- **No timeout on `apiFetch` or the S3 client.** A hung dependency means a long spinner. Both are shared, and a timeout on `apiFetch` could cut off a cold start, so it needs a decision of its own. A PATCH that ends an upload also waits for the storage delete after the change is saved.
- **Member writes are safe for two people at once.** Role change and removal are conditional on the role that was read (`memberships.repository.ts:57-75`), and adding relies on UNIQUE (`user_id`, `company_id`).
- **Company creation is one transaction.** A slug taken between the check and the insert is a 409 that asks to try again.
- **Statements are small:** 2 to 3 per route, under 0.1 ms and at most 30 buffers. Nothing here grows with the platform.
- **An upload that outlives its row** (a link saved from a request that began before the upload) leaves at most one object per company, as ADR-0009 accepts.
- **Public pages after a branding change:** `expirePublicJob(slug)` covers the job pages, the listing and the branding, because all three carry the company tag (`web/lib/public-jobs.ts:50,89,126`).

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/companies/companies.controller.ts` | full | nothing |
| `apps/api/src/companies/companies.module.ts` | full | nothing |
| `apps/api/src/companies/companies.repository.ts` | full | 1, 4; "first company" under left alone |
| `apps/api/src/companies/companies.service.ts` | full | 2, 4 |
| `apps/api/src/companies/company-member.guard.ts` | full | nothing |
| `apps/api/src/companies/company.controller.ts` | full | 4 (no delete route) |
| `apps/api/src/companies/company.policy.ts` | full | nothing |
| `apps/api/src/companies/company.ts` | full | nothing |
| `apps/api/src/companies/current-membership.decorator.ts` | full | nothing |
| `apps/api/src/companies/dto/add-member.dto.ts` | full | nothing |
| `apps/api/src/companies/dto/create-company.dto.ts` | full | nothing |
| `apps/api/src/companies/dto/update-company.dto.ts` | full | nothing |
| `apps/api/src/companies/memberships/dto/update-member.dto.ts` | full | nothing |
| `apps/api/src/companies/memberships/member.policy.ts` | full | nothing |
| `apps/api/src/companies/memberships/members.controller.ts` | full | 5 |
| `apps/api/src/companies/memberships/members.service.ts` | full | nothing |
| `apps/api/src/companies/memberships/memberships.repository.ts` | full | nothing |
| `apps/web/app/(dashboard)/companies/new/page.tsx` | full | nothing |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/members/page.tsx` | full | 5 |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/settings/page.tsx` | full | 1 |
| `apps/web/app/(dashboard)/dashboard/page.tsx` | full | left alone (redirect) |
| `apps/web/app/(dashboard)/dashboard/settings/page.tsx` | full | nothing |
| `apps/web/app/(dashboard)/layout.tsx` | full | nothing new (A-21) |
| `apps/web/app/(onboarding)/onboarding/page.tsx` | full | nothing |
| `apps/web/app/actions/companies.ts` | full | 4 |
| `apps/web/app/actions/members.ts` | full | nothing |
| `apps/web/components/dashboard/add-company-wizard.tsx` | full | 3, 4 |
| `apps/web/components/dashboard/company-page.tsx` | full | 5 |
| `apps/web/components/dashboard/logo-form.ts` | full | 1 |
| `apps/web/components/dashboard/members/add-member-dialog.tsx` | full | 3 |
| `apps/web/components/dashboard/members/member-actions.tsx` | full | 3 |
| `apps/web/components/dashboard/nav-user.tsx` | full | 3 |
| `apps/web/components/onboarding/onboarding-choice.tsx` | full | 3, 4 |
| `apps/web/lib/prepare-logo.ts` | full | nothing |
| `packages/shared/src/color.ts` | full | nothing |
| `packages/shared/src/companies.ts` | full | nothing |
| `packages/shared/src/company-logo.ts` | full | 2 |
| `packages/shared/src/members.ts` | full | 4 (an owner cannot leave) |
