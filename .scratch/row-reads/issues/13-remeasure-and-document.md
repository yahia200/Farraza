# 13: Re-measure and update the docs

**What to build:** The report ends with measured after numbers next to the before numbers, and the docs describe what was built.

**Blocked by:** 01 to 11

**Status:** ready-for-agent

- [ ] Each row of the report's before and after table is measured again on the integrated branch, or marked as not measured with the reason
- [ ] Web request counts are checked on a production build that does not use ports 3000 or 3001
- [ ] `docs/db-schema.md` and the `.claude/rules` files match the code
- [ ] Full build, lint, type checks and tests pass
