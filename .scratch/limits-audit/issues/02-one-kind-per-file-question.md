# 02: One kind per file Question

**What to build:** The add-question menu offers Document, Image, Video and Audio. A file Question accepts exactly one of them, with that kind's own suggested and maximum size (Document 5/20 MB, Image 10/20, Video 100/100, Audio 10/25). It stays one question type holding a list of kinds. Spec stories 4-13.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The menu offers the four file choices, and the kind can still be switched on the Question
- [x] A Question with no kind or more than one kind is refused
- [x] Each kind accepts its maximum and refuses 1 MB more, with a message naming the allowed range
- [x] Switching kind updates a size the recruiter never changed, and keeps one they did
- [x] Length limits for video and audio behave as before
- [x] The Applicant sees the kind and size the Question takes
- [x] Shared package tests cover every kind; database documentation is updated
- [x] Seed scripts still produce valid forms

## Comments

- One table, `FILE_SIZE_MB` in `packages/shared/src/files.ts`, holds each kind's suggested size, maximum and the noun for its message, so the schema, the builder and the server agree.
- The size range depends on the kind, so it is checked in a `superRefine` on the config rather than on `maxSizeMb` alone (`packages/shared/node_modules/zod/v4/classic/schemas.d.ts`).
- The kind is a radio group, since exactly one can be chosen. A draft saved earlier with several kinds shows none selected until one is chosen.
- Fixed while finishing: an unescaped apostrophe in a test name stopped `forms.service.spec.ts` from being parsed, so none of its tests ran.
- `seed-landing-extras.ts` asks for one video of up to 100 MB, which is still valid.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- The menu lists Document, Image, Video and Audio, starting at 5, 10, 100 and 10 MB. Switching an untouched Video to Document changed 100 to 5 and removed the length limit; 21 MB is refused with the range for documents.
- What the Applicant sees was not opened in the browser: the text comes from the shared file rules, which the shared tests cover.
