# Uploaded company logos live in a public bucket, at one fixed address, written only by the API

Status: accepted (2026-12-23; checked against RustFS only)

A Company can upload its logo instead of pasting a link (`.scratch/company-logo-upload/spec.md`). The logo is the first stored file that anyone may read: the public careers and apply pages show it to people who are not signed in. It goes in a second bucket whose policy lets anonymous users read single objects and nothing else (`docker/rustfs-public-policy.json`), at `<companyId>/logo`, one object per company, overwritten by the next upload. The file travels browser → Server Action → API (`PUT /api/companies/:slug/logo`), and the API is the only writer: it checks the bytes and then writes, so nothing unchecked is ever public. The database holds only `companies.logo_uploaded_at`; the address is built from `S3_PUBLIC_URL`, the company id and that time (`?v=`), so each upload has a new URL, the object can be cached for a year, and moving storage is a setting change.

Considered options:

- **A presigned PUT from the browser, as applicant files use** — rejected. In a public bucket the bytes would be readable before the API had looked at them, and at a fixed key a bad upload would replace the live logo. A logo is small enough (900 KB cap) to pass through the servers.
- **A public prefix inside the applicant bucket** — rejected: one wrong policy line would expose CVs. Two buckets keep the private one private by default.
- **Serving logos through the web app or the API from the private bucket** — rejected: every public page view would cost a request and egress on our own servers, and we would be writing the caching a bucket already does.
- **The browser posting straight to the API** — rejected: the browser never calls the API (`.claude/rules/web.md`), so this would need cross-origin cookies and CORS for one form.

Consequences:

- Production needs the public bucket, its read-only policy, `S3_PUBLIC_BUCKET` and `S3_PUBLIC_URL` before this ships, or the API does not boot (`docs/db-schema.md` §9). A CDN in front of it must keep the query string in its cache key, or a new logo stays hidden behind the old one.
- The object is overwritten before the database update. If that update fails, a previous upload is already replaced under its old `?v=` address. Accepted.
- Nothing keeps old logos, and there is no cleanup job: replacing overwrites, and removing or switching to a link deletes. A failed delete is logged and leaves the object readable at its address until the next upload overwrites it.
- A company has one logo, an upload or a link; a CHECK refuses both.

References: `apps/api/node_modules/@aws-sdk/client-s3/dist-types/commands/PutObjectCommand.d.ts`, `apps/api/node_modules/@nestjs/platform-express/multer/interceptors/file.interceptor.d.ts`, `apps/web/node_modules/next/dist/docs/app/api-reference/config/next-config-js/serverActions.md`, https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-policies.html
