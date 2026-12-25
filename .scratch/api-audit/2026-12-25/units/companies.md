# companies

## Flows

Request counts are read from the code; `limits-audit/03-jobs-candidates-pipeline.md` measured the same `users/me` + `companies` pair on job pages. Statements for GET routes are from `baseline.json`; for writes they are repository calls counted in the code. "Shell" is `GET /users/me` (1 statement) plus `GET /companies` (2 statements).

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Any dashboard page, full load | 2 for the shell, plus the page's own | 3 for the shell | - | `app/(dashboard)/layout.tsx:62-74`. `getCompany` picks from `getMyCompanies` (`lib/dal.ts`), so no third request |
| Any company page, link navigation | 1 (`/companies`), plus the page's own | 2 | - | `company-page.tsx:40`; the private cache is not kept on the server between requests |
| Members page, full load | 3: companies, users/me, members | 2 + 1 + 3 | - | `members/page.tsx:29`. A link navigation is also 3, because the page asks for the current user itself |
| Company settings page, full load | 2 (shell only) | 3 | - | `[companySlug]/settings/page.tsx:19` |
| Account settings page, full load | 2 (shell only) | 3 | - | `dashboard/settings/page.tsx:60` shares `getCurrentUser` with the layout |
| `/dashboard` | shell, then a redirect that loads the company page | 3 + the next page | - | `dashboard/page.tsx:16` |
| `/companies/new` | shell only | 3 | - | the wizard is a client component |
| Onboarding page | 2, in parallel | 3 | - | `onboarding/page.tsx:29` |
| Onboarding "Check again" | 1; when there is a company, a redirect to `/dashboard` | 2 | - | `actions/companies.ts:70-86` |
| Create company | 1 POST, then the next page is read again | session, slug check, then 2 inserts in a transaction | - | `companies.service.ts:33-45`, `companies.repository.ts:33-46` |
| Save settings, no file | 1 PATCH + shell | session, membership, update | 1 bucket delete when an upload is removed or replaced by a link | `actions/companies.ts:96-120`, `companies.service.ts:59-76` |
| Save settings with a picked file | PUT + shell, then PATCH + shell | 3 for each write | 1 bucket write | `logo-form.ts:91-102`: two Server Actions, each one revalidating |
| Add member | 1 POST + shell + members | session, membership, user by email, insert | - | `members.service.ts:23-43` |
| Change role / remove | 1 + shell + members | session, membership, target, conditional write | - | `members.service.ts:45-74`; removing also cascades to `application_views`, which is indexed on `membership_id` |

No background job belongs to this unit.

## Candidates

### Every company, member or sign-in action empties the public page cache of all companies
- Where: `apps/web/app/actions/companies.ts:60`, `:84`, `:161`; `apps/web/app/actions/members.ts:56`, `:83`, `:101`. The same call outside this unit: `actions/auth.ts:38`, `:58`, `:66`; `actions/email-verification.ts:35`, `:53`; `actions/password-reset.ts:76`; `app/auth/oidc/[provider]/callback/route.ts:31`; `actions/jobs.ts:71`, `:94`, `:121`; `actions/forms.ts:55`, `:84`. Hit by it: `lib/public-jobs.ts` (`getPublicJob`, `getCompanyJobs`, `getBranding`).
- Claim: `revalidatePath('/', 'layout')` expires the tag `_N_T_/layout`, which every route carries, so one sign-in or role change at any company makes the cached careers and apply pages of every other company stale. The next visitor to each of those pages waits for the API (2 requests: branding, plus job or listing), so the "one hour" cache lasts only until anyone on the platform does anything, and it gets worse with every new customer.
- Evidence: Measured on Next 16.5.3's own modules, not on a running app or on Vercel. I stored an entry for `/other-co/designer` in the built-in `remote` handler, then expired the tags `revalidatePath` produces:
  - `revalidatePath('/', 'layout')` expires `_N_T_/layout`. That is in the page's implicit tags, and the entry meets the wrapper's discard condition (`entry.timestamp <= implicitTagsExpiration`, `next/dist/server/use-cache/use-cache-wrapper.js:2799-2802`).
  - `revalidatePath('/(dashboard)', 'layout')` expires `_N_T_/(dashboard)/layout`. That is not in the page's tags, and the entry stays valid.
  - Vercel's own handler was not tested. The documented contract asks every handler to honour these tags (`next/dist/docs/app/api-reference/config/next-config-js/cacheHandlers.md`, "Soft Tags"). To settle it: on the deployed app, open an apply page twice, sign in elsewhere, open it again and look for new `/api/public/...` requests in the API log.
- Change: use `revalidatePath('/(dashboard)', 'layout')` in these places. The browser's cache is still cleared, because any `revalidatePath` clears it (`revalidate.js`, `pathWasRevalidated`; `functions/revalidatePath.md`, "Good to know"), and the private reads are never stored on the server. Public pages keep their explicit `expirePublicJob` / `expireCompanyJobs`; I checked that every action that changes public data already calls them. Risk: the "currently" in that doc means a later Next version may clear only the matching path, so the landing page's signed-in state should be checked after an upgrade. `.claude/rules/web.md:34` tells people to write `'/'` and needs the same edit.

### The dashboard shell asks the API twice on every full page load
- Where: `apps/web/app/(dashboard)/layout.tsx:62-74`; `apps/web/lib/dal.ts` (`getCurrentUser`, `getMyCompanies`); `apps/web/app/(dashboard)/dashboard/[companySlug]/members/page.tsx:29`; `apps/api/src/companies/companies.controller.ts:16-20`.
- Claim: every full load of every dashboard page sends `GET /users/me` and `GET /companies`, always together, and so does every save that revalidates. One response could carry both, which saves one billed request each time, and one more on a link to Members, which asks for the current user only to get your own id.
- Evidence: Traced. The layout always renders both slots. `baseline.json`: `/users/me` is 1 statement (the session with its user) and `/companies` is 2 (the same session read, then the memberships), so the user is already loaded when `/companies` is answered. This is not A-16, which was about statements inside one request.
- Change: a route in the companies module that answers `{ user, companies }` from `@CurrentUser()` and `listForUser`, and one private-cached DAL function that `getCurrentUser` and `getMyCompanies` pick from. 3 statements become 2. Keep `/users/me` for `getCurrentUserOrNull` (landing page, `/verify-email`), which needs no companies. Cost: a new route and a DAL change. The two sidebar slots would then fail together, which matters little while A-21 is open.

### Saving settings from an open tab silently undoes another admin's rename or color
- Where: `apps/web/components/dashboard/logo-form.ts:98-102`; callers `company-settings-form.tsx:43`, `branding-card.tsx` (`onSubmit` in `BrandingBody`), `add-company-wizard.tsx:134`; `apps/api/src/companies/companies.repository.ts:87-93`.
- Claim: Save always sends the name and the color as the form loaded them, changed or not. If admin B renames the company while admin A has Settings open, A's color change puts the old name back on the dashboard and the public pages, and neither is told. The branding card on the overview does the same with a name it does not even show, and it clears a color someone else has just set.
- Evidence: Traced, and the two writes replayed in SQL in a rolled-back transaction: name set to `Company 150 Ltd`, then the stale form's `UPDATE ... SET name = 'Company 150', brand_color = '#112233'` returned `Company 150`. The same fault was already fixed for the logo only (`planLogoSave` in `packages/shared/src/company-logo.ts:69-95`).
- Change: send only the fields that differ from the form's loaded values, as `loadedLink` already does for the link, and no name at all from the branding card and the wizard. The API already leaves missing keys alone (`packages/shared/src/companies.ts:52-60`). About ten lines in the web app. When only a file was picked, the PATCH can then be skipped, which saves a request. Two people changing the same field still ends with the last save.

### Creating a company again after a lost answer makes a second one that cannot be removed
- Where: `apps/web/components/dashboard/add-company-wizard.tsx:72-80`; `apps/web/components/onboarding/onboarding-choice.tsx:84-91`; `apps/api/src/companies/companies.service.ts:33-45`, `:105-113`.
- Claim: if the connection drops after the API has created the company, the form shows nothing (neither submit handler catches, unlike the branding step at `add-company-wizard.tsx:140`) and the button becomes active again. A second click creates a second company, `acme-e69c`, and the owner is stuck with both.
- Evidence: Traced for the web part. The API part was run on the built `CompaniesService` with a fake repository: two calls with `Acme` gave slugs `acme` and `acme-e69c`. Nothing undoes it: the API has no route that deletes a company (the only `@Delete` is for members), an owner cannot leave (`packages/shared/src/members.ts:53`), and the slug cannot be edited (`updateCompanySchema`). How often answers are lost is not measured.
- Change: first, catch the error in both forms and say "Check your company list before trying again" (a few lines, no API change). To close it fully, let the form make an id once and send it as the company's id; on a primary key conflict where the caller is already the owner, answer with the existing company. That adds one optional field to `createCompanySchema`.

### Removing a logo while someone uploads one leaves the company with a broken logo
- Where: `apps/api/src/companies/companies.service.ts:70-74` (row first, then delete the object) and `:90-91` (object first, then the row); both use the one key from `packages/shared/src/company-logo.ts:39-41`.
- Claim: admin A removes the logo, or replaces it with a link, while admin B uploads one. If B's file is written before A's delete reaches the bucket and B's row is saved after A's, the row says "uploaded" but the file is gone. The sidebar and the public pages then point at a missing image until someone uploads again.
- Evidence: Reproduced on the built `CompaniesService` with a fake repository and bucket and chosen delays. Order: A's row cleared, B's object written, object deleted, B's row saved. Result: `logoSource: upload`, object in bucket: false. Every step can happen in production, but the window is only as long as one or two bucket calls, so it is rare. ADR-0009 accepts a failed update after an overwrite, not this.
- Change: the smallest is to stop deleting the object. A removed logo then stays readable at its old address until the next upload, at most one 900 KB file per company, which ADR-0009 already accepts for a failed delete. If a removed logo must disappear, put the upload time in the key (it is already stored in `logo_uploaded_at`) so a delete can only hit the old file; that reverses the ADR's fixed address and needs a plan for logos already uploaded.

## Checked and left alone

- `GET /companies` reads all memberships in the baseline (201 rows, no index entries) only because the table is tiny. With sequential scans off, Postgres uses the index on `user_id`: 3 buffers. It does not grow with the platform.
- Saving a picked logo sends about 6 requests where 3 would do (two Server Actions, each re-reading the shell). Rare, so not worth its own change; the third candidate removes part of it.
- Role changes and removals are conditional on the role that was checked, and adding a member relies on the unique index, so double clicks and two admins at once are safe.
- The slug check before the insert can race, but the unique index turns that into a 409 with a clear message.
- The logo upload checks size and bytes before writing, and a failed bucket write leaves the row unchanged.
- The members list has no limit: A-15, unchanged.

Note on method: the two service experiments imported `apps/api/dist`, which loads the API's database module. Its `dotenv` import may have loaded `apps/api/.env` into that process. The repositories and the bucket were fakes, the scripts made no query, and no value was printed or read by me.

## Files

| File | Read | Result |
|---|---|---|
| `apps/api/src/companies/companies.controller.ts` | full | The dashboard shell asks the API twice |
| `apps/api/src/companies/companies.module.ts` | full | nothing |
| `apps/api/src/companies/companies.repository.ts` | full | Saving settings from an open tab |
| `apps/api/src/companies/companies.service.ts` | full | Creating a company again; Removing a logo while someone uploads |
| `apps/api/src/companies/company-member.guard.ts` | full | nothing |
| `apps/api/src/companies/company.controller.ts` | full | nothing |
| `apps/api/src/companies/company.policy.ts` | full | nothing |
| `apps/api/src/companies/company.ts` | full | nothing |
| `apps/api/src/companies/current-membership.decorator.ts` | full | nothing |
| `apps/api/src/companies/dto/add-member.dto.ts` | full | nothing |
| `apps/api/src/companies/dto/create-company.dto.ts` | full | nothing |
| `apps/api/src/companies/dto/update-company.dto.ts` | full | nothing |
| `apps/api/src/companies/memberships/dto/update-member.dto.ts` | full | nothing |
| `apps/api/src/companies/memberships/member.policy.ts` | full | nothing |
| `apps/api/src/companies/memberships/members.controller.ts` | full | nothing |
| `apps/api/src/companies/memberships/members.service.ts` | full | nothing |
| `apps/api/src/companies/memberships/memberships.repository.ts` | full | nothing |
| `apps/web/app/(dashboard)/companies/new/page.tsx` | full | nothing |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/members/page.tsx` | full | The dashboard shell asks the API twice |
| `apps/web/app/(dashboard)/dashboard/[companySlug]/settings/page.tsx` | full | nothing |
| `apps/web/app/(dashboard)/dashboard/page.tsx` | full | nothing |
| `apps/web/app/(dashboard)/dashboard/settings/page.tsx` | full | nothing |
| `apps/web/app/(dashboard)/layout.tsx` | full | The dashboard shell asks the API twice |
| `apps/web/app/(onboarding)/onboarding/page.tsx` | full | nothing |
| `apps/web/app/actions/companies.ts` | full | Every company, member or sign-in action empties the public page cache |
| `apps/web/app/actions/members.ts` | full | Every company, member or sign-in action empties the public page cache |
| `apps/web/components/dashboard/add-company-wizard.tsx` | full | Creating a company again; Saving settings from an open tab |
| `apps/web/components/dashboard/company-page.tsx` | full | nothing |
| `apps/web/components/dashboard/logo-form.ts` | full | Saving settings from an open tab |
| `apps/web/components/dashboard/members/add-member-dialog.tsx` | full | nothing |
| `apps/web/components/dashboard/members/member-actions.tsx` | full | nothing |
| `apps/web/components/dashboard/nav-user.tsx` | full | nothing |
| `apps/web/components/onboarding/onboarding-choice.tsx` | full | Creating a company again |
| `apps/web/lib/prepare-logo.ts` | full | nothing |
| `packages/shared/src/color.ts` | full | nothing |
| `packages/shared/src/companies.ts` | full | nothing |
| `packages/shared/src/company-logo.ts` | full | Removing a logo while someone uploads |
| `packages/shared/src/members.ts` | full | nothing |
