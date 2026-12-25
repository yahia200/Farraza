# Public apply, uploads and storage

Short version: the file and transport limits are mostly sensible. There are three limits worth changing, one that may be too short, and a few small optimisations. Nothing was run or measured; everything comes from reading the code.

## Over-estimated defaults

| # | What (file:line) | Current | Suggested | Why | Effect on existing data/users | Confidence |
|---|---|---|---|---|---|---|
| 1 | Stored CV text cap, `CV_TEXT_CAP` (`packages/shared/src/cv-text.ts:24`) | 50,000 chars | 20,000 | A CV of a few pages is far below this (inferred, no CV lengths measured). The cap bounds the row size and the embedding work: chunks are 1,600 chars with 200 overlap (`embedding-match.ts:12-20`), so up to about 36 chunks per CV today and about 14 at 20,000. | Stored rows stay as they are (the cut happens on write, `normalizeCvText`). Longer new CVs are cut, never refused. Requirement keywords past the cut would not be found. | Medium-low |
| 2 | Builder's suggested size for a `document` question (`packages/shared/src/files.ts:102-103`) | 10 MB | 5 MB | The CV slot already caps the same formats at 5 MB (`files.ts:17`). | Suggestion only. Saved questions keep their 10 MB (the builder then treats it as the recruiter's own choice, `file-config-editor.tsx:60`). | Medium |
| 3 | Largest size a recruiter may set, `MAX_FILE_SIZE_MB` (`files.ts:96`) | 200 MB | 100 MB (equal to the video suggestion) | One un-resumable PUT from an applicant's phone: a failure restarts it. It also sets how much storage one upload can take, and abandoned uploads are never deleted. | Published forms keep working (the public path does not re-validate, `applications.repository.ts`, `form.fields as FormFields`). A builder draft holding more than 100 MB would be refused on its next save until lowered. `docs/db-schema.md` says 1-200. | Low-medium |

The suggested video size (100 MB), audio (25 MB) and image (10 MB) are reasonable. A minute of phone video can be tens of MB to over 100 MB (from memory), so lowering the video suggestion would refuse real answers.

### Possibly too SMALL (inferred, not tested)
`DOWNLOAD_URL_TTL_SECONDS = 300` (`apps/api/src/storage/storage.ts:29`) is also the life of the link the `<video>`/`<audio>` player streams from (`file-viewers.tsx`, `MediaViewer`, `preload="metadata"`). A recruiter who pauses for over 5 minutes, or seeks into an unbuffered part after that, should get a refused range request, which shows as "Your browser can't play this file." Suggested: 1 hour for video and audio view links only; keep 5 minutes for downloads, images and PDFs. Trade-off: a leaked link lives longer. Check by opening a video, waiting 6 minutes and seeking.

## Optimisations

### O1. One bucket request per file at submit instead of two, and check files in parallel
- `apps/api/src/applications/applications.service.ts:366-389, 406, 415`.
- Now: for each file, one after another, `HeadObject` then a ranged `GetObject` (64 KiB). CV plus 2 attachments = 6 sequential bucket round trips inside the applicant's submit, which is Cloud Run billed time.
- Change: keep only the ranged GET and take the total size from its `ContentRange` (`bytes 0-65535/<total>`; field in `apps/api/node_modules/@aws-sdk/client-s3/dist-types/commands/GetObjectCommand.d.ts`; the total after the slash is HTTP behaviour, from memory, check against R2). A missing key then throws `NoSuchKey`, not `NotFound`. Run the files with `Promise.all`, keeping the error order.
- Saving: 6 sequential requests become 3 parallel ones for that example. No database change. Latency not measured.
- Effort: S. Trade-off: `docs/db-schema.md` §9 and the storage fakes in the specs change.

### O2. Abandoned uploads are never deleted (already known)
- `docs/db-schema.md` §9 ("Orphaned pending uploads"), also in `.scratch/row-reads/report.md`.
- Each removed, replaced or never-submitted file keeps a row and an object. Not urgent at this size; storage grows without limit.
- Change: delete `pending` rows older than a day with their objects. The `(status, created_at)` index is already there. Because Cloud Run scales to zero it needs an outside trigger (for example a daily scheduled request).
- Effort: M. Trade-off: new protected endpoint and a scheduler to run.

### O3. Public page reads are counted against the web server's own rate limit
- `apps/web/lib/public-jobs.ts:56, 92, 129` call plain `fetch` with no `x-client-ip` or secret, so the API counts them by the web server's address against the global 100/min (`app.module.ts:62`, `trusted-client-throttler.guard.ts`).
- Caching hides this normally. A burst of cache misses (a crawler trying many made-up slugs) could hit 429, and visitors needing an uncached page would get an error. Inferred, not tested; Vercel may use several outgoing addresses.
- Change: let requests carrying the internal secret and no client IP skip the limit for the public GETs, or leave it.
- Effort: S. Trade-off: the made-up-slug traffic then reaches the database unlimited. **Suggested: leave it** unless 429s show in the logs.

### Not worth doing
- `createUpload` reuses `findOpenJob` (`applications.repository.ts:131`), which also reads Requirements that uploads don't use: one indexed query per file.
- A cold public page makes 2 API requests (branding in the layout, job or listing in the page) although the second response also contains the branding. Both are cached and shared, so warm visits make none.

## Checked and fine
- CV 5 MB; image compression (2560 px, quality 0.8, from 512 KiB up) with no extra requests.
- Logo: 2 MB pick, 900 KB sent, 512 px, multer limits of 1 file and 0 fields, cached for a year with `?v=`.
- Upload URL TTL 300 s (one URL per chosen file; "Try again" mints a new one).
- Rate limits: uploads 20 / 10 min, submit 5 / 10 min, global 100 / min per visitor. Failed submits also count, which could matter for many applicants on one shared network; no change suggested.
- Submit body limit 1 MB (equal to the Server Action limit), 100 kB elsewhere.
- Public cache `cacheLife('hours')` (revalidate 1 h, expire 1 day: `node_modules/next/dist/docs/app/api-reference/functions/cacheLife.md`) with tags expired on company, job and form changes. Already accepted in row-reads.
- Browser-side: CV read timeout 15 s, submit waits 5 s for it, 30 PDF pages, media length timeout 15 s, 64 KiB server sniff.
- Upload flow per file is minimal: one Server Action, one API call, one PUT (plus the browser's CORS preflight).

## Questions for the owner
1. Do you expect applicants to send video answers? If not, lowering the size ceiling (row 3) costs nothing; if long videos matter, keep 200 MB.
