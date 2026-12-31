---
description: who may create a Company, and the company logo
paths:
  - "apps/api/src/companies/**"
---

# Companies

- **Creating a Company** (`.scratch/beta/spec.md`): `CompaniesService.creation(user)` decides, and the first reason that applies wins: the User is already an Owner (409 `already_owner`), then their email isn't verified (403 `email_not_verified`). The codes and texts are `COMPANY_CREATION_REFUSALS` in `@repo/shared` (`company-creation.ts`); the API sends the code as `errorCode`, and the web app matches on it. `create` asks `creation` first, and `GET /api/company-creation` answers it as `{ refusal }` (null: they may), so the screens show the reason before the form. A new reason is a line in that record, a check in `creation` and a `case` in the web's `CompanyCreationRefused`. The route isn't under `companies/`, where "creation" could be a Company's slug.
  - **One Company per Owner is exact.** `CompaniesRepository.createWithOwner` locks the User's row (`forNoKeyUpdate`), looks for a Company of theirs and inserts, in one transaction, and returns `null` if there is one. `creation` alone would let two requests at once both pass. There is no unique index, because Owners of several from before the Beta keep them.
  - Being added as a Member (`MembersService`) checks none of this, and a Member of any number of Companies can still create their own.
- **Logo** (ADR-0009, `docs/db-schema.md` §3.3 and §9): a pasted link (`logo_url`) or an uploaded image (`logo_uploaded_at`), never both. `PUT .../logo` (multipart `file`; `FileInterceptor`, memory storage, `limits` of `LOGO_MAX_UPLOAD_BYTES`, one file and no fields, so multer answers 413 over the cap) → `CompaniesService.uploadLogo`: `CompanyPolicy` `update`, size and `sniffFileType` (PNG, JPEG, WebP; else 400 on path `logo`), `StorageService.putPublicObject`, then the row. `update`: a `logoUrl` that is a string or `null` also clears `logoUploadedAt` and deletes the object afterwards (a failure is logged, not thrown); leaving it out keeps the logo. Both company repositories build the response's `logoUrl` with `companyLogo` (`@repo/shared`), so a new query that returns a logo must select `id` and `logoUploadedAt` and do the same. Member responses also carry `logoSource` (`upload`, `link`, `null`); public ones don't. Specs: `companies.service.spec.ts`.
