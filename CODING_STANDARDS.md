# Coding standards

For reviews: what no tool checks. Lint, types, tests and the Prisma contract are `pnpm check`'s job. How each app is built is in `.claude/rules/web.md` and `.claude/rules/api.md`, which list the guide of each area; words are in `GLOSSARY.md`.

## Tests

- **A fake refuses whatever the real one refuses.** A hand-written repository, queue or store in `apps/api/src/testing/` returns or throws what Postgres, BullMQ or storage would for a duplicate, a locked job, a missing row. A kinder fake hides the bug: two sign-ups with one email, and two Re-checks started together, both passed their unit tests and gave a 500 for real.
- **A test can fail.** The change says what was broken on purpose to see it red. Look hardest at a test that something is absent, unchanged or cached: it also passes when the thing never happened.
- **The expected result is the exact right one**, not "anything but today's wrong one".

## Code

- **Two calls at once.** Between a check and the write that relies on it, someone else can act. The write carries the condition, or a unique index settles it and its error becomes the normal answer.
- **A comment says what is true now.** A change that makes one wrong, or a guide in `.claude/rules/` or `docs/`, corrects it.
