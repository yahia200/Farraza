# 10: Faster file checks at submit

**What to build:** At submit, an Applicant's files are checked in parallel. Where the storage library types and provider documentation confirm that a ranged read reports the total size, that read replaces the separate metadata call. Spec stories 14, 15.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The documentation check is recorded in this ticket with its references; if it cannot confirm, both calls stay and only parallelism is added
- [x] Files are checked in parallel and errors keep the same order
- [x] Missing object, size mismatch and wrong format give the same messages as before
- [x] Application tests cover those cases and several files at once

## Comments

**Documentation check (2026-12-25): confirmed, so the metadata call is gone.**

- Library: `ContentRange` on the GetObject output (`apps/api/node_modules/@aws-sdk/client-s3/dist-types/models/models_0.d.ts`), and the example `bytes 0-9/43` for a range request in `dist-types/commands/GetObjectCommand.d.ts`; the number after the slash is the whole object's size.
- Cloudflare R2: `Range` is listed as implemented for GetObject (https://developers.cloudflare.com/r2/api/s3/api/); a ranged request always answers 206 (release note of 2022-11-17) with `Content-Range` (2022-09-27) (https://developers.cloudflare.com/r2/platform/release-notes/); an unsatisfiable range is `InvalidRange`, 416 (https://developers.cloudflare.com/r2/api/error-codes/).

Decisions the spec did not settle:

- Every file row is matched before the bucket is asked anything, so a conflict costs no reads, and nothing is deleted until every check has answered.
- A `Content-Range` with no size is an error, not a guess: a wrong size would delete a good upload.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- With RustFS, files of 150 to 300 KB submitted, so the size came from `Content-Range`. A missing CV, a program renamed to PDF and a missing image came back together, in form order. R2 itself has not been tried.
