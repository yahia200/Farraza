# 14: The skill, the docs and a reliability pass

**What to build:** Any later session can run the suite and explain a failure the same way, and the finished suite is shown to be stable. Stories 1, 4.

**Skill:** `.claude/skills/e2e/SKILL.md`, with the test flow and failure rules from the spec, how to write a test, and the known traps.

**Docs**

- `CLAUDE.md`: the commands, the new tools in the documentation table, and the line "There are no API e2e tests".
- `.claude/rules/api.md` and `.claude/rules/web.md`: when a change needs an E2E test and when a spec or shared test is enough.
- `docs/branching.md`: checked against what ticket 15 wrote.

**Blocked by:** 02 to 13, 15

**Status:** ready-for-agent

- [ ] The full suite passes 5 times in a row in random order (`--shuffle`), with retries at 0
- [ ] It passes with one worker and with the default number
- [ ] The full run and `@smoke` are timed against the targets (10 and 2 minutes, build excluded). A miss is reported with the slowest tests, not hidden by dropping tests
- [ ] A fresh session, given only the skill, runs the suite and correctly explains one failure planted on purpose
- [ ] Works from a git worktree, with the database container started from the main checkout
- [ ] API coverage of the repositories can't be read from this suite, so none is claimed

## Comments
