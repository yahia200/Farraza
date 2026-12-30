# cv-reading

Read at commit 9b6fb48. Timings are from this Windows machine (Node, the built `packages/shared/dist`), on made-up texts and hand-made PDFs only. `test/cvs/` was not opened.

## Flows

| Page, action, route or job | API requests | Statements | Other calls | Notes (file:line) |
|---|---|---|---|---|
| Apply page, a CV is picked: read it and fill the form | 0 for the reading. The upload beside it is 1 (`createUpload`) | 0 for the reading | The reader library, downloaded on the first pick (`pdfjs.mjs`: 1.45 MB, 434 KB gzipped; `mammoth.browser.min.js`: 405 KB, 101 KB gzipped) | `upload-control.tsx:173` → `use-cv-autofill.ts:133` (`pick`) → `cv-reader.ts:137` → `import("unpdf")` at `:59`, or `import("mammoth")` at `:87` and `import("jszip")` at `:112`. The text and the first page's layout go to `extractContactSuggestions` in the browser (`use-cv-autofill.ts:77`). The PDF is walked twice (`cv-reader.ts:66`, `:73`), at most 30 pages |
| "Try again" on a failed CV upload | 1 (`createUpload`) | not this unit | 1 PUT | Does not read the CV again (`upload-control.tsx:172-173`) |
| Send | 1 (`POST /api/public/:companySlug/:jobSlug/applications`) | 1 `INSERT` into `cv_texts`, inside the submit's transaction | - | Waits up to 5 s for a running read (`use-cv-autofill.ts:161-175`). The text is cleaned and cut in the browser (`cv-reader.ts:162`), in the Server Action (`app/actions/applications.ts:46`), in the API's body schema (`cv-text.ts:64-72`) and in the service (`applications.service.ts:336`). The API then runs the extractor once (`:341`) and the keyword match once (`:320`). Insert: `applications.repository.ts:301-312` |
| Candidate detail | not this unit | 1 on `cv_texts` (`status` only, 3 buffers, 0.01 ms in the baseline) | - | `pipeline.repository.ts:392`. The text is not selected |
| Re-check count | not this unit | 1 joining `cv_texts` on `status = 'readable'` | - | `recheck.repository.ts:66`. A CV stored as `failed` is never selected |

The rest of the submit (finding the Job, checking the files, the other inserts, queueing the score) belongs to the submit flow and was read only to see what happens to the CV text.

## Candidates

### A dropped connection while the CV is picked leaves the CV "could not be read" for good, even after "Try again" works

- Where: `apps/web/lib/cv-reader.ts:59`, `:87`, `:167-168`; `apps/web/components/apply/upload-control.tsx:172-173`, `:296`; `apps/web/components/apply/use-cv-autofill.ts:141-150`, `:163`; `apps/api/src/applications/applications.service.ts:302-321`; `apps/api/src/recheck/recheck.repository.ts:66`, `:96`, `:132`, `:171`
- Claim: The PDF or Word reader is downloaded at the moment an applicant picks a CV, together with the upload, so a short network drop fails both. "Try again" repeats only the upload: the Application is saved with a good CV file but the text status `failed`, and that Application then never gets a keyword match or a match score, with nothing a Member can do about it.
- Evidence: Traced, each hop:
  1. `send()` calls `onPick(file)` and then `createUpload` (`upload-control.tsx:173`, `:176`). `onPick` starts `readCv`, whose first step after reading the local file is `import("unpdf")` or `import("mammoth")`.
  2. In the built app's chunk loader (`apps/web/.next/static/chunks/turbopack-*.js`, functions `F` and `W`), a script that fails to load is tried once more after 200 to 600 ms, then the import is rejected. The loader forgets the failed entry, so a later `import()` would download it again.
  3. `readCv` turns the rejection into `{ text: "", status: "failed" }` (`cv-reader.ts:167-168`), and the hook keeps that as the final result (`use-cv-autofill.ts:145`).
  4. The upload fails too and shows "Try again", which calls `send(file, { reduce: false })`. `onPick` is skipped when `reduce` is false (`upload-control.tsx:173`), so no second read starts. The upload succeeds.
  5. On Send, `cvTextForSubmit` returns the stored `failed` result at once (`use-cv-autofill.ts:163`).
  6. The API stores the `failed` row, skips the keyword match (`applications.service.ts:318`) and, with Layer 3 on, writes `not_scored / cv_unreadable` (`:308`). Members see "CV could not be read." (`candidate-requirements.tsx:41`).
  7. `cv_texts` is written once and never updated (`docs/db-schema.md` §3.22), and all four Re-check queries join on `status = 'readable'`, so no later step repairs it.

  The 15 s limit has the same ending: it includes the download (`cv-reader.ts:147-158`), so a connection that needs longer than that for the PDF reader (434 KB gzipped, about 230 kbit/s) ends as `failed` although the library may arrive later. Not tried in a browser: load the apply page, switch DevTools to Offline, pick a CV, go back online, press "Try again", send, and look at `cv_texts.status`.
- Change: Keep the picked `File` in `useCvAutofill` and, in `cvTextForSubmit`, when the finished read is `failed`, call `readCv(file)` once more inside the existing 5 s wait. About five lines in one file, and no change to the API. It also covers a drop that hits only the reader and not the upload. Cost: a CV that is really broken is tried twice, so its applicant can wait up to 5 s at Send. It does not fill the form, because the applicant has already done that by then. Reading again on "Try again" as well would bring Autofill back, but `pick` clears the suggestions first, so call it only when the last read failed.

### Half an emoji in a CV makes every submit with that CV fail

- Where: `packages/shared/src/cv-text.ts:36-49` (`normalizeCvText`); `packages/shared/src/cv-contacts.ts:148`, `:181` (labelled location); `packages/shared/src/cv-groups.ts:173-176`, `:287-291` (job title and company); `apps/api/src/applications/applications.service.ts:341`; `apps/api/src/applications/applications.repository.ts:302-311`
- Claim: An emoji is two halves (a surrogate pair), and some PDFs give the reader only one of them. If that half lands in a value the extractor picks up (a labelled location, or a job title or company), Postgres refuses the `cv_texts.result` JSON, the whole submit is rolled back, and the applicant sees "Something went wrong. Please try again." on every try with that CV.
- Evidence: Measured at each end; the steps between were traced.
  - The reader can produce it: a hand-made PDF with the line "Location: Cairo, Egypt" and a glyph named `uniD83D`, read with the installed `unpdf` 3.1.0 and `mergePages: true`, came out of `normalizeCvText` as `"Location: Cairo, Egypt \ud83d"`. The same PDF with a correct glyph name, or with both halves, gave a whole emoji. A half in the PDF's `ToUnicode` table did not reproduce it: pdf.js turns that into another character.
  - The extractor keeps it: `extractContactSuggestions` returned `"Cairo, Egypt \ud83d"` for a `contact.location` Question. In a second test, `"Software Engineer\ud83d"` came back as the job title of an Experience Entry. Both passed `parseAnswers`.
  - Postgres refuses it: the same `INSERT INTO cv_texts` on `farraza_scale`, in a transaction that was rolled back, worked with the whole emoji and failed with half of one: `22P02 invalid input syntax for type json`, "Unicode low surrogate must follow a high surrogate." Prisma sends JSONB with `JSON.stringify` (`@prisma/orm-target-postgres` `dist/codecs-*.mjs:306`), which writes the half as `\ud83d`, as the test did.
  - `submit` handles only file conflicts and unique violations (`applications.repository.ts:355-362`), so this is a 500, which the web app shows as the general message (`app/actions/applications.ts`, `default`).

  How often real CVs do this is unknown. It needs an unusual PDF, a form with a location Question or an Experience group from the presets, and the half in one of those lines. ADR-0006 says a CV's text "never fails a submit".
- Change: In `normalizeCvText`, replace unpaired halves before the cut with `text.replace(/\p{Surrogate}/gu, "\uFFFD")`, and add a test (tried in Node: it replaces only unpaired halves and keeps whole emoji). One line, and it covers the browser, the Server Action and the API, because all three call it. `String.toWellFormed` would do the same, but the package compiles against the `es2022` library, which does not have it (`packages/shared/tsconfig.json:7`). The browser also writes these values into the form's answers, which go into another JSONB column, and the same line fixes that. An applicant who pastes half an emoji into an answer by hand is not covered.

## Checked and left alone

- **One pattern in the extractor is slow on hostile text.** `raw.replace(/[.,;:!?)\]>]+$/, '')` (`cv-contacts.ts:120`) grows with the square of the run length: `www.` followed by 49,995 `)` and an `a` took 1.3 s in the API's extractor, during which the API answers nobody. A normal 50,000-character text took 7 ms, a run of dots took as long as the `)`, and 20 other hostile shapes took 15 ms or less. It takes a deliberately crafted request with a real uploaded CV, limited to 5 per 10 minutes per visitor, so no rule of the bar covers it. If the file is edited anyway, putting `(?<![.,;:!?)\]>])` in front of the pattern makes it linear (0.3 ms on the same text), like the `EMAIL` fix explained at `:34-39`.
- **The extractor's result is stored and nothing reads it** (`cv_texts.result`, `applications.repository.ts:299`). Decided in ADR-0006, and it costs a few milliseconds a submit.
- **The text is cleaned four times** on its way to the database. Each pass is linear, and the repeats are deliberate (`applications.service.ts:328-329`).
- **Reads of `cv_texts`**: the baseline's request-time reads select only the status or a count, never the text.
- **The PDF is walked twice**, for text and for layout: at most 30 pages, in the applicant's browser.
- **A stuck PDF can freeze the page**, because the reader runs on the page's own thread. Known and documented at `cv-reader.ts:132-136`.

## Files

| File | Read | Result |
|---|---|---|
| `apps/web/lib/cv-reader.ts` | in full | "A dropped connection while the CV is picked..." |
| `packages/shared/src/cv-autofill.ts` | in full | nothing |
| `packages/shared/src/cv-contacts.ts` | in full | "Half an emoji in a CV..." (and the slow pattern, left alone) |
| `packages/shared/src/cv-groups.ts` | in full | "Half an emoji in a CV..." |
| `packages/shared/src/cv-layout.ts` | in full | nothing |
| `packages/shared/src/cv-mode.ts` | in full | nothing |
| `packages/shared/src/cv-name.ts` | in full | nothing |
| `packages/shared/src/cv-text.ts` | in full | "Half an emoji in a CV..." |
| `packages/shared/src/docx-text.ts` | in full | nothing |

Also read outside the unit, to follow the flow: `apps/web/components/apply/use-cv-autofill.ts` and `upload-control.tsx` in full; parts of `apply-form.tsx`, `apps/web/app/actions/applications.ts`, `apps/api/src/applications/applications.service.ts`, `applications.repository.ts` and `apps/api/src/recheck/recheck.repository.ts`.
