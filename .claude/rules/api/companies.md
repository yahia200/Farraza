---
description: the company logo
paths:
  - "apps/api/src/companies/**"
---

# Companies

- **Logo** (ADR-0009, `docs/db-schema.md` §3.3 and §9): a pasted link (`logo_url`) or an uploaded image (`logo_uploaded_at`), never both. `PUT .../logo` (multipart `file`; `FileInterceptor`, memory storage, `limits` of `LOGO_MAX_UPLOAD_BYTES`, one file and no fields, so multer answers 413 over the cap) → `CompaniesService.uploadLogo`: `CompanyPolicy` `update`, size and `sniffFileType` (PNG, JPEG, WebP; else 400 on path `logo`), `StorageService.putPublicObject`, then the row. `update`: a `logoUrl` that is a string or `null` also clears `logoUploadedAt` and deletes the object afterwards (a failure is logged, not thrown); leaving it out keeps the logo. Both company repositories build the response's `logoUrl` with `companyLogo` (`@repo/shared`), so a new query that returns a logo must select `id` and `logoUploadedAt` and do the same. Member responses also carry `logoSource` (`upload`, `link`, `null`); public ones don't. Specs: `companies.service.spec.ts`.
