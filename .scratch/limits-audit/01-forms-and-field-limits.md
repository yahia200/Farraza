# Forms and field limits

Report only; nothing was changed. Sizes such as "words" and "pages" are general estimates, not measured from this app's data. No database was read, so how many stored forms use any value is unknown.

## The long-answer default

- **Current value: 5,000 characters** (about 800 words, around two pages). Set in `apps/web/components/dashboard/jobs/form-builder/field-types.ts:65` (`newField`). The largest a recruiter can type is **10,000** (`packages/shared/src/form-fields.ts:68`).
- **Unset does not exist.** `maxLength` is required by the schema (`form-fields.ts:68`, not optional or nullable). A new question is pre-filled with 5,000, so a recruiter who does nothing publishes 5,000. Clearing the box gives `NaN` (`question-card.tsx`, the `config.maxLength` input), and saving fails with "Set an answer limit from 1 to 10,000 characters."
- The applicant sees it as "0 / 5,000 characters" (`apps/web/components/apply/question-step.tsx:127-130`).
- **Suggested: default 1,000** (about 150-200 words, a solid "why this job" answer). 2,000 if you expect cover letters typed into a question. It is a one-number change and recruiters can still raise it.

## Over-estimated defaults

| # | What (file:line) | Current | Suggested | Why | Effect on existing data/users | Confidence |
|---|---|---|---|---|---|---|
| 1 | Long-answer default, `form-builder/field-types.ts:65` | 5,000 | 1,000 | See above. Long answers are also read whole for every card when a Job has Highlighted questions (`apps/api/src/pipeline/pipeline.repository.ts:141-155`). | None. Only newly added questions; saved forms keep their number. | High |
| 2 | Long-answer hard cap, `packages/shared/src/form-fields.ts:68` | 10,000 | 5,000 | Nobody needs four pages in one box. Also, 50 questions x 10,000 non-Latin characters is about 1 MB, the limit of the submit path (`apps/api/src/common/body-limits.ts:18`; Next's Server Action default, `apps/web/node_modules/next/dist/docs/app/api-reference/config/next-config-js/serverActions.md`, "bodySizeLimit"). That is an extreme case worked out from the numbers, not tested. | Published forms and stored answers are unaffected: answers are checked against the form's own stored number (`answers.ts:77`). A draft, or a published form opened in the builder, with more than 5,000 cannot be saved until that number is lowered. | Medium |
| 3 | CV text kept per CV, `packages/shared/src/cv-text.ts:24` | 50,000 | 20,000 | A 2-4 page CV is roughly 5,000-12,000 characters. The cap bounds what is stored, read again by Re-check, and embedded: at 1,600-character windows with 200 overlap (`embedding-match.ts:14-20`), a maximal CV is about 36 chunks, against about 15 at 20,000. Only unusually long (or padded) CVs hit it, so the saving is a worst-case bound, not an everyday one. | Stored texts are not re-cut. New very long CVs (academic ones) lose their tail for keyword and meaning matching. Update the tests and `docs/db-schema.md` if they state the number. | Medium |

Two settings have **no cap at all**. They are not over-estimates, so they are only noted:

- Video/audio length (`form-fields.ts:114-118`): no maximum and no pre-filled value, so the recruiter must invent a number in seconds. A pre-fill of 120 in the builder would be kinder. The file size limit still bounds the upload.
- Questions inside a repeating group (`form-fields.ts:166`): `.min(1)` only, and `MAX_FIELDS` counts top-level questions. The builder has no "add sub-question", so only a direct API call by a manager can exploit it. `.max(20)` would close it without touching any Preset (the largest has 5).

## Optimisations

No DB or request optimisation worth doing was found in this area beyond the limits above. One to keep in mind:

### Board reads every answer to show up to 3 highlighted ones
- `apps/api/src/pipeline/pipeline.repository.ts:141-155`, called from `pipeline.service.ts:183`.
- Now: when a Job has Highlighted questions, each card row carries the whole `answers` JSON. Same number of queries and rows, more bytes (size unmeasured).
- Change: none now. Lowering the long-answer default (row 1) shrinks it. Picking only the highlighted keys in SQL would need raw SQL.
- Saving: bytes only. Effort M. Trade-off: less conventional query for little gain at about 100 applicants per job.

## Checked and fine

- Short answer: default 200, cap 500 (`field-types.ts:63`, `form-fields.ts:60`).
- 50 questions per form, 50 options per question, option label 100, question 200, help text 500 (`form-fields.ts:6-46`). Generous, but they cost nothing unless used.
- Repeating group entries: cap 10, Presets 5. Preset text limits 100-150, work description 1,500, years 1950-2100 (`presets.ts:59-117`).
- Screening rules 20, words 20 x 60 characters, relative dates 3,650 days (`screening-rules.ts:18-24`).
- Requirements 10, keywords 15 x 40, text 200 (`requirements.ts:12-15`). Highlights 3, rating criteria 5.
- Job title 120, description 10,000 (a long job advert is 3,000-6,000, and the box costs nothing until used) (`jobs.ts:11-19`). Company and person names 100, notes 5,000, password 12-128, link 2,048.
- File question suggestions: document and image 10 MB, audio 25, video 100, maximum 200 (`files.ts:96-107`). A minute or two of phone video is large, so 100 is reasonable. Documents could be 5 to match the CV, but it matters little.
- CV 5 MB; logo pick 2 MB, upload 900 KB, 512 px; image resize 2,560 px.
- CV reading: 30 PDF pages, 15 s read, 5 s wait at submit (`apps/web/lib/cv-reader.ts:42-51`). DOCX preview 10 MB.
- Form draft backup is debounced 500 ms and stays in the browser (`use-form-backup.ts:99`), so it costs no requests.
- Form endpoints use the light job lookup (`jobs.service.ts:60`), with no extra Requirements or Application-count query.
- New applications count stops at 100: already decided in the row-reads work.

## Questions for the owner

1. Do you expect applicants to write cover letters inside a long-answer question? If yes, make the default 2,000 instead of 1,000.
2. Do any real forms already use a long-answer limit above 5,000? If yes, lower only the default (row 1) and leave the cap (row 2).
