Status: resolved

# Company logo upload

Related: `docs/db-schema.md` (§3 `companies`, §9 Object storage), `.claude/rules/api.md`, `.claude/rules/web.md`, the "Company logo: upload instead of a link" entry in `docs/feature-backlog.md` (superseded by this spec where they differ), the glossary entry **Company**.

## Problem Statement

A Company can only set its logo by pasting an `https://` link, so it has to host the image somewhere itself. Many companies have the logo as a file and nowhere to put it.

## Solution

Next to the logo link, an owner or admin can upload an image. The file goes through the web server to the API, which checks it and stores it in a new public bucket at one fixed address per company, overwriting the previous upload. The link option stays. A company has at most one logo: an upload or a link, whichever was saved last.

## User Stories

1. As an owner or admin, I want to upload my logo from my computer, so that I don't need to host it myself.
2. As an owner or admin, I want to keep using a link instead, so that a logo I already host still works.
3. As an owner or admin, I want to preview the picked image before saving, so that I don't publish the wrong file.
4. As an owner or admin, I want the live logo to change only when I press Save, so that picking a file is safe to undo.
5. As an owner or admin, I want picking a file to clear the link and typing a link to drop the picked file, so that it is clear which one will be saved.
6. As an owner or admin, I want a Remove button, so that I can go back to initials.
7. As an owner or admin, I want a large image shrunk for me, so that I don't have to resize it first.
8. As an owner or admin, I want a clear message when a file is the wrong type or too large, so that I know what to pick instead.
9. As an owner or admin, I want a refused file to leave my current logo and settings as they were, so that trying is safe.
10. As an owner or admin, I want to upload from Settings, from step 2 of "Add company" and from the branding card, so that every place that takes a link also takes a file.
11. As an owner or admin, I want saving another setting not to disturb my uploaded logo, so that renaming the company never removes it.
12. As an applicant, I want to see the new logo on the public pages soon after it is saved, so that the page matches the company.
13. As an applicant, I want a missing or broken logo to fall back to initials, so that the page still reads well.
14. As a recruiter or interviewer, I want the logo in the company switcher, so that I can tell companies apart.
15. As a security reviewer, I want every file checked by its bytes before it becomes public, so that nothing but a PNG, JPEG or WebP is ever served.
16. As a security reviewer, I want only owners and admins of a company to write its logo, so that no one can change another company's image.
17. As a developer, I want the bucket address out of the database, so that moving storage needs only a setting change.

## Implementation Decisions

**Database** (`apps/api/src/prisma/contract.prisma`; follow the `prisma-8` skill)

- `companies` gains `logo_uploaded_at` (`timestamptz`, nullable). `logo_url` keeps holding pasted links only.
- A CHECK refuses both being set at once.
- No `files` row: the object's path is derived from the company id, and `files` rows require a Job.

**Storage**

- A second bucket, public for reads of single objects, not listable, and never written by a browser. No CORS rules.
- One object per company: `<companyId>/logo`, with no extension. Its `Content-Type` is the sniffed type, and its `Cache-Control` is `public, max-age=31536000, immutable`.
- The public address is `<S3_PUBLIC_URL>/<companyId>/logo?v=<logo_uploaded_at in ms>`, so each upload has a new URL. **To verify against RustFS first:** that an anonymous GET with the extra `?v=` still serves the object.
- `StorageService` gains a put and a delete for the public bucket (`PutObjectCommand`, `DeleteObjectCommand` in `@aws-sdk/client-s3`). Same endpoint and credentials as today.
- Two required settings, `S3_PUBLIC_BUCKET` and `S3_PUBLIC_URL`, added to `apps/api/src/config/env.schema.ts` and `CLAUDE.md`. In production `S3_PUBLIC_URL` must be `https://`, checked with a `refine` as `SMTP_URL` is.
- `docker-compose.yml` `createbuckets` creates the public bucket and gives anonymous users `s3:GetObject` only (`aws s3api put-bucket-policy`). **To verify:** that RustFS honours the policy.

**API**

- `PUT /api/companies/:companySlug/logo`, multipart, one field `file`. `FileInterceptor` from `@nestjs/platform-express` (`multer/interceptors/file.interceptor.d.ts`; multer 2.5.0 comes with that package), memory storage, `limits.fileSize` set to the shared upload cap.
- Type the uploaded file with a small local interface (buffer and size). No `@types/multer` dependency.
- Guarded like the settings update: `CompanyMemberGuard`, `@Can.Anyone()` on the route (`src/route-access.spec.ts` requires a declaration), then `CompanyPolicy.update` (owner or admin) in the service. The global rate limit (100 a minute) applies.
- The service sniffs the bytes with `sniffFileType` (`storage/file-sniff.ts`) and allows only `image/png`, `image/jpeg` and `image/webp`. SVG, GIF and animated PNG (`image/apng`) are refused. The browser's declared type and the file name are ignored.
- Order: check, write the object, then set `logo_uploaded_at` and clear `logo_url`. A refused file writes nothing. A missing or refused file is a 400 with `errors: [{ path: 'logo' }]`.
- `PATCH /api/companies/:companySlug` keeps its shape. `logoUrl` omitted leaves the logo alone; a string sets a link and clears an upload; `null` removes both. When an upload is cleared, the object is deleted after the database update; a failed delete is logged and does not fail the request.
- Every response that has `logoUrl` today keeps it, now holding the link or the built upload address, from one pure function. The repositories that map company rows use it, including the public branding and job queries.
- Member-facing company responses also carry `logoSource`: `upload`, `link` or `null`. Public responses do not. In the web app, `MyCompany` and `toMyCompany` (`lib/dal.ts`) copy fields one by one, so add it there.

**Shared** (`packages/shared`)

- Allowed types; `LOGO_MAX_PICK_BYTES` (2 MB); `LOGO_MAX_UPLOAD_BYTES` (900 KB); `LOGO_MAX_DIMENSION` (512).
- A pure function that decides what a Save sends: a logo upload or not, and whether `logoUrl` is omitted, a string or `null`. **An untouched form with an uploaded logo must omit `logoUrl`.** Sending the empty link field as `null` would delete the upload, and sending the built address back would turn it into a link.

**Web**

- One logo control used by all three forms: preview, **Upload image**, **Remove**, link field. The picked file is part of the form state, so it makes the form dirty and Cancel drops it. While an uploaded logo is live the link field is empty. Remove takes effect on Save.
- The preview of a picked file is a local object URL, revoked when replaced or unmounted.
- A file over 2 MB is refused on pick. Otherwise it is shrunk to at most 512px with `browser-image-compression` (`node_modules/browser-image-compression/README.md`), keeping its type, with `useWebWorker: false` as `lib/compress-image.ts` does. The applicant settings there are not reused (they skip small files and allow 2560px). Animated images are not re-encoded. If the result, or the original when shrinking fails, is over 900 KB, it is refused with a message.
- Save: validate name and color, send the logo if one was picked (Server Action with `FormData`), then PATCH the rest. If the logo step fails, nothing else is sent.
- The default 1 MB Server Action limit stays (`next/dist/docs/app/api-reference/config/next-config-js/serverActions.md`).
- `apiFetch` (`apps/web/lib/api.ts`) sets `content-type: application/json` on any body without one. It must leave a `FormData` body alone, or the multipart boundary is lost.
- After a logo change, do what the settings action does today: `revalidatePath('/', 'layout')` and `expirePublicJob(slug)`.
- The circle crop of the logo stays as it is.

**Docs**

- `docs/adr/0009-*.md`: uploaded logos live in a public bucket at a fixed path, written only by the API. Record the options turned down (presigned upload, public prefix in one bucket, serving through the web app, browser straight to the API).
- Update `docs/db-schema.md` (column, CHECK, §9 second bucket and its production setup), the env list in `CLAUDE.md`, `.claude/rules/api.md` and `web.md`, and remove the backlog entry.

## Testing Decisions

A good test checks behaviour through the public function or service, not how it is built inside.

- **API service spec (main seam),** with the real service and `CompanyPolicy` over an in-memory fake repository and a fake storage service, as `src/jobs/jobs.service.spec.ts` does: each allowed type is stored and recorded; a wrong type writes nothing; a recruiter and an interviewer are refused; a link clears an upload and deletes the object; `null` removes both; an omitted `logoUrl` keeps the upload; a failed delete does not fail the update; a failed storage write leaves the company unchanged.
- **Shared:** what a Save sends, for each combination of current logo source and form change; the address function.
- **By hand, against RustFS and in the browser:** the bucket policy and `?v=`; all three forms; a large image; a wrong file; replace, remove and switch to a link; the public pages after each.

## Out of Scope

- A cropping tool, or changing the circle shape.
- SVG logos.
- Keeping previous logos.
- Saving a logo without a color on the branding card: it keeps requiring a color, as today.
- Checking pixel dimensions on the server; the byte cap is the limit there.

## Further Notes

- **Accepted risk:** the object is overwritten before the database update. If that update fails, a previous upload is already replaced, under its old `?v=` address.
- **Accepted risk:** if the logo step succeeds and the PATCH after it fails, the new logo stays while name and color are unchanged.
- **Deploy first:** the production environment needs the public bucket, its read-only policy and both settings before this ships, or the API will not boot. How a provider grants public reads differs, and only RustFS will have been checked.
