# 01: Tighter long-answer limit

**What to build:** A new long-answer Question starts at 1,500 characters, and no one can set a limit above 5,000. Existing Questions keep their number. Spec stories 1-3.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] A newly added long-answer Question shows 1,500 as its limit
- [x] A limit of 5,000 saves; 5,001 is refused with a message naming the new range
- [x] Published form versions and stored answers are untouched
- [x] Shared package tests cover both sides of the maximum
- [x] Database documentation states the new range
- [x] Seed scripts still produce valid forms

## Comments

- The maximum lives in the shared schema (`packages/shared/src/form-fields.ts`), the starting value in the builder (`newField` in `field-types.ts`), as before.
- The seed scripts use 2,000 for long answers, inside the new range.
- Reference: Zod number checks, `packages/shared/node_modules/zod/v4/classic/schemas.d.ts`.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- A new long-answer Question starts at 1,500; 5,001 is refused with "Set an answer limit from 1 to 5,000 characters."
