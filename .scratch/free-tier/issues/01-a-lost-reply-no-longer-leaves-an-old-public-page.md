# 01: A lost reply no longer leaves an old public page

**What to build:** When a manager saves a Job's title or description, or an owner or admin saves the Company's name, color or logo, the public pages show it at the next load, also when the reply to the save got lost. The person is told that the save may have worked, and what they typed stays. Spec: "Public pages", stories 1 to 8. Closes finding A-59.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The three saves follow the rule that open, close and publish use: refresh after every outcome except a clear refusal, decided before the outcome is looked at. No reply or a server error uses the softer refresh, so the person's own screen is not replaced by an error page
- [ ] Job details refresh the Job's page and the Company's list. Company settings and logo refresh every public page of the Company
- [ ] With no reply, the three saves answer with the existing "may have worked" message instead of throwing, and the form keeps what was typed
- [ ] "File too large" (413) is a clear refusal, so it refreshes nothing. Unit test in the shared package
- [ ] A save on another Company's address still clears none of that Company's cached pages
- [ ] End-to-end tests: a lost reply for each of the three saves. The A-59 test becomes a normal test instead of an open finding. written, type-checked and linted. Not run: the suite runs only before a push to `main`
- [ ] The audit ledger marks A-59 as fixed, and the guide of the apply page lists the three saves with the others
- [ ] `pnpm check` passes
