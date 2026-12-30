# cv-reading

Read at 9b6fb48. The unit has no GET route of its own, so `baseline.json` has no entry for it; the statement counts for the submit are read from the code, not measured.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Applicant picks a CV on the apply page | 0 for the read. The upload beside it is 1 (`createUpload`) | 0 for the read | First pick downloads the reader: `unpdf` + PDF.js (about 445 KB gzip from the installed files) or `mammoth` (about 101 KB) plus `jszip` | `upload-control.tsx:173` -> `use-cv-autofill.ts` `pick` -> `cv-reader.ts:137` `readCv` (15 s limit, `:42`; 30 pages, `:45`). In Node, `readCv` took 6 ms for a 2-page and 63 ms for a 30-page synthetic PDF, once PDF.js was loaded |
| Autofill from the text | 0 | 0 | none | `cv-contacts.ts:217` `extractContactSuggestions` -> `cv-name.ts` `findName`, `cv-groups.ts:389`; the values go in through `cv-autofill.ts:50` and `:102` |
| Applicant presses Send | 1 (`POST /api/public/:company/:job/applications`), after waiting up to 5 s for a read still running | 4 to find the Job, 1 for the files, then one transaction of up to 8 (candidate, application, events, file, CV text, Requirement result, match score, Job date) with one file | 1 ranged storage read per file; 1 queue insert when Layer 3 is on | `apply-form.tsx:307`, `cv-reader.ts:51`; `applications.service.ts:176`; `applications.repository.ts:131`, `:204`, `:238` |
| Server side of the CV text | part of the submit | the `cv_texts` insert | none | Cut and cleaned by `cvTextSchema` (`cv-text.ts:64`), again in `applications.service.ts:336`, then parsed at `:341`, on the API's only thread |

## Candidates

### A CV read that fails once is never tried again, so a readable CV is stored as "could not be read" for good

- Where: `apps/web/components/apply/upload-control.tsx:172-173` and `:294-296` ("Try again" does not call `onPick`), `apps/web/components/apply/use-cv-autofill.ts` (`pick` stores the failed result in `settled`; `cvTextForSubmit` returns `settled.current.cv` at once), `apps/web/lib/cv-reader.ts:59`, `:87`, `:146-161` (library `import()` and the 15 s limit), `apps/api/src/applications/applications.service.ts:306-308`, `:318`, `:335-339`, `apps/api/src/recheck/recheck.repository.ts:66`, `:96`
- Claim: The reader is downloaded at the moment the CV is picked, so a dropped connection then fails both the upload and the read. "Try again" repeats only the upload, and the Application is saved with a `failed` CV text: Members see "CV could not be read", it gets no keyword match and no match score, and nothing can repair it later.
- Evidence: Traced, with the reader's part run.
  1. The applicant picks a CV while the connection drops. `send` calls `onPick(file)` (`upload-control.tsx:173`), and `readCv` starts `import("unpdf")` (`cv-reader.ts:59`).
  2. The chunk request fails. In the built Turbopack runtime (`apps/web/.next/static/chunks/turbopack-3-ry682tkyiqk.js`, an older local build) a chunk is retried once after 200 to 600 ms, then the import rejects. `readCv` returns `failed` and the hook keeps it in `settled`.
  3. The upload fails too, and the applicant sees "Try again". It calls `send(file, { reduce: false })`, which skips `onPick`. The upload now works.
  4. Send: `cvTextForSubmit` returns the old `failed` result without waiting. The API stores `status = 'failed'` with empty text, no Requirement result, and `not_scored / cv_unreadable` when Layer 3 is on.
  5. Re-check joins `cv_texts` on `status = 'readable'`, and nothing updates a `cv_texts` row, so the state is permanent.

  Run against the real `cv-reader.ts` in Node with a synthetic PDF: with the `unpdf` import made to fail, `readCv` gave `failed`; reading the same file again with the import working gave `readable`, 8,403 characters. A read that needed 300 ms under a 100 ms limit gave `failed`, and reading again gave `readable`, so the 15 s limit has the same effect: a slow first download counts as a failure even if the applicant spends another ten minutes on the form. Not measured: how often this happens to real applicants (`SELECT status, count(*) FROM cv_texts GROUP BY 1` in production would give the upper bound), and the whole sequence in a browser.

  Not decided earlier: cv-autofill ticket 09 and ADR-0006 say a failed read must not block the submit, and neither mentions a second attempt.
- Change: Keep the picked `File` in a ref in `useCvAutofill`. In `cvTextForSubmit`, when the settled result is `failed`, call `readCv` once more under the same 5 s limit. That covers "Try again" and the 15 s limit in one place. Cost: a CV that really is broken is read twice, which adds up to 5 s to Send in the worst case. Calling the reader again on "Try again" as well would also give back the suggestions.

### One submit can hold the whole API for one to two seconds with a crafted CV text

- Where: `packages/shared/src/cv-contacts.ts:120` (`raw.replace(/[.,;:!?)\]>]+$/, '')` in `findLinks`), reached from `apps/api/src/applications/applications.service.ts:341`
- Claim: The pattern that trims punctuation from the end of a link takes quadratic time on a link full of punctuation that ends in a letter. The extractor runs on the API's only thread, so every other request on that instance waits.
- Evidence: Measured on this machine with the built `@repo/shared`, text `https://a` + dots + `a`: 6,250 characters 32 ms, 12,500 143 ms, 25,000 654 ms, 50,000 (the cap) about 1 to 2.5 s over several runs. A 5 ms timer in the same process was held up for 2,765 ms. Random fuzzing (40,642 texts of 20,000 characters, with Education, Experience and contact questions) gave 99 over 30 ms, and the 25 slowest all had this shape; the other patterns in the unit stayed fast.

  Who can do it: anyone, on an open Job. A Job that takes a CV needs one uploaded file first, because the text is only parsed when a CV file is attached (`applications.service.ts:333`). The parse runs before the duplicate check, and a duplicate leaves the file pending, so one upload can be reused. The throttle allows 5 submits per 10 minutes per address (`applications.public.controller.ts`). No normal CV has this shape, so this is about abuse only and does not clearly fit a rule in `bar.md`. It is listed because the code already promises the opposite: `cv-contacts.ts:35-41` says the patterns must stay linear, and `cv-contacts.test.ts` ("hostile CV text") tests for it but has no case with a link full of punctuation.
- Change: `/(?<![.,;:!?)\]>])[.,;:!?)\]>]+$/`, the same lookbehind the email pattern uses. It took 0.2 ms on the 50,000-character text and gave the same result as the old pattern on 200,000 random strings. Add the shape to the "hostile CV text" tests. Results do not change, so `CV_EXTRACTOR_VERSION` can stay.

## Files

| File | Read | Result |
|---|---|---|
| `apps/web/lib/cv-reader.ts` | in full | "A CV read that fails once is never tried again". Also seen, below the bar: `extractTextItems` reads every page and only the first is used; the comment at `:69` says it has no page option, but the installed 3.1.0 has `pages` (`unpdf/dist/index.d.mts:23`). It costs a few milliseconds on a 2-page CV |
| `packages/shared/src/cv-autofill.ts` | in full | nothing |
| `packages/shared/src/cv-contacts.ts` | in full | "One submit can hold the whole API" |
| `packages/shared/src/cv-groups.ts` | in full | nothing |
| `packages/shared/src/cv-layout.ts` | in full | nothing (browser only) |
| `packages/shared/src/cv-mode.ts` | in full | nothing |
| `packages/shared/src/cv-name.ts` | in full | nothing |
| `packages/shared/src/cv-text.ts` | in full | nothing. A broken emoji half (a lone surrogate) passes `normalizeCvText` and Postgres refuses it in the `result` JSONB, which would fail the submit. Not raised: PDF.js pairs surrogates when it reads a font's Unicode map (`readToUnicode`), and no real CV that produces one was found |
| `packages/shared/src/docx-text.ts` | in full | nothing (runs only in the applicant's own browser) |

Read along the way, not part of the unit: `use-cv-autofill.ts`, `upload-control.tsx` and `apply-form.tsx` (the submit part) in `apps/web/components/apply/`, `apps/web/app/actions/applications.ts`, `applications.service.ts` (to line 420) and `applications.repository.ts` (from line 100) in `apps/api/src/applications/`, `apps/api/src/common/body-limits.ts`, `packages/shared/src/answers.ts` (to line 230).
