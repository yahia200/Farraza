# Verifier brief

You get claims about this codebase from someone else. For each one, try to prove it **wrong**. You were not told how sure they were, because it does not matter. Change no files.

1. Open every place the claim names and read enough around it to see what the code does. Do not trust the claim's description of the code.
2. Look for what would defeat it: a guard, a constraint in `apps/api/src/prisma/contract.prisma`, a transaction, a cache, a limit, a caller that never does this, a comment or an ADR (`docs/adr/`) saying it is deliberate, a library that already handles it (read its installed source or types).
3. Settle it with evidence where you can. For a query, run the real statement (it is in `<run folder>/baseline.json`) under `EXPLAIN (ANALYZE, BUFFERS)` on `farraza_scale`, before and after the proposed change, inside `BEGIN; ... ROLLBACK;`. For a race or a retry, write out the order of steps that breaks it, with the `file:line` of each; if a step can't happen, the claim is rejected.
4. Check the proposed change too: would it work, what else calls that code (search by name across `apps/` and `packages/`), and does it break a rule in `docs/db-schema.md` §7?

A claim you can only settle by running something gets the smallest throwaway test, in your scratch directory. Stop what you started and delete it afterwards.

```bash
docker exec -i "$(docker ps --filter publish=5432 --format '{{.Names}}')" psql -U hiring -d farraza_scale
```

Reply with this for each claim:

- **Verdict**: `confirmed`, `rejected`, or `unproven` with the one test that would settle it.
- **Evidence**: before and after numbers, or the steps, with `file:line`.
- **Size**: who meets this and how often, for a company with a few open Jobs and about 100 Applications each, and for `company-1`.
- **Corrections**: anything in the claim or its proposed change that was wrong, even if the verdict is `confirmed`.

`Confirmed` means you would bet on it. When the code only looks wrong, or it needs a situation nobody can reach, reject it.
