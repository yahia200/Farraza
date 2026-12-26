# 11: Re-checks and match scores finish and show up

**What to build:** Tests of the background queue on real Postgres, with the fake embedder. Story 16.

- **A submit** with a readable CV gets its Requirement result at once and its match score shortly after. Both show on the Candidate.
- **Changed Requirements:** the Re-check button gives the right number, the run finishes, the count goes to 0, and the board shows the new results without a manual reload.
- **A CV that can't be read** is marked so, and doesn't block the run.
- **The embedder fails for one Application:** the submit still succeeds, and that Application shows its state instead of a score. A later Re-check scores it.
- **An API that can't reach its queue** exits with an error instead of starting. This starts a second API process on a spare port, with the queue address pointing at a closed port.

The fake embedder needs a way to fail for one Application only. A marker word in the invented CV is enough.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [x] Every point above
- [x] Results are waited for on the page or through the API, with no fixed waits
- [x] The second API process is stopped even when its test fails
- [x] A-41 (a Re-check while the embedder is down wipes scores) isn't tested here. It is open and goes in ticket 12
- [x] Seen failing for the right reason: record what was broken

## Comments

Built on 26 December 2026: `apps/e2e/tests/background-work.spec.ts` (`@background`, 5 tests), `apps/e2e/support/embedder.ts`, and a failing word in `apps/e2e/setup/fake-embedder.ts`. 50 of 50 passed with `--repeat-each=10` (52 s).

**How the embedder fails for one Application.** `startOutage()` gives a word. The embedder refuses every call that holds it, until `end()`. In a CV's text it stops the scoring of that Application only. In the text of a new Requirement it stops the scoring of the whole Job, which is what A-41 in ticket 12 needs: there the CVs already have stored vectors, so a Re-check doesn't send them again.

**What is shown after a failed submit.** The Application says "Scoring…" while the queue tries again, for about 150 s. The test doesn't wait for that. It changes the Requirements, so that a Re-check takes the Application at once; that Re-check fails and the sheet says "Not scored: the scoring service failed.". The outage ends and the next Re-check scores it, with no other change.

**Not shown here:** that "Scoring…" turns into "Not scored" by itself after the fifth try. `apps/api/src/embedding-match/match-scoring.processor.spec.ts` covers that step without a real queue.

**Seen failing:**

| Test | Broken | Failure |
|---|---|---|
| Submit | Requirement result not saved at submit (`applications.service.ts`) | No `requirementCheck` on the Candidate |
| Submit | Scoring not queued (`applications.service.ts`) | The state stays `scoring` |
| Changed Requirements | `refreshCandidates()` removed (`recheck-control.tsx`) | The board keeps the old "Missing must-have" |
| CV that can't be read | `t.status = 'readable'` removed from the queries (`recheck.repository.ts`) | The button says "Re-check 2" instead of 1 |
| Embedder fails | `embedder_failed` removed from the queries (`recheck.repository.ts`) | No "Re-check 1" after the failed one |
| No queue | The boot doesn't wait for the queue (`queue-startup.ts`) | The API keeps running. The test failed after 60 s and its process was gone |

`startServer` now shows the last 60 log lines instead of 40: the reason the API gave was on the 41st.
