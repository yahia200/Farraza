# 03: Re-check driven by the open page

**What to build:** Re-check runs as a chain of short requests from the open page, and is disabled with the reason when it cannot score. Spec: "Re-check". Stories 4, 5, 6, 7.

The loop in `RecheckService.run` becomes one batch per call. The start and status routes are replaced by one batch route; the count route also says whether scoring is paused. The batch route keeps today's authorization (`JobPolicy`, `update`). The button and loop decisions stay pure functions in `packages/shared/src/recheck-progress.ts`.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Service tests: a run over several batches does each Application once; the time limit ends a batch after at least one; a Requirements edit mid-run starts over on the new version; a failing embedder still ends the run; a run that was cut off continues
- [ ] Service tests while paused: keyword checks are done, scores are neither counted nor tried
- [ ] Shared tests: labels, disabled states and when to ask for the next batch
- [ ] The tooltip says "Keep this page open until it finishes." while running
- [ ] When paused with no keyword work left, the button is disabled and its tooltip gives the reason. No alert, toast or error is shown
- [ ] A pause that starts mid-run ends in the same disabled state
- [ ] Leaving the page stops the loop, and a failed request stops it with the existing "Check again"
- [ ] The candidate pages are refreshed when a run ends, also when it ends early
- [ ] Other controls were checked: nothing else in the web app calls the embedder
- [ ] Checked in a browser: a run, a run cut off by leaving, and the paused state
- [ ] `.claude/rules/web/job-settings.md`, `.claude/rules/api/background-work.md` and the end-to-end tests are updated
