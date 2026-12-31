# 02: Public pages stay cached for a week

**What to build:** A visit to a public page that didn't change no longer wakes the database every hour, only about once a week. Edits still show at the next load. Spec: "Public pages", stories 3, 9 and 10.

**Blocked by:** 01 (the hourly refresh hides the missed ones that 01 fixes)

**Status:** ready-for-agent

- [ ] The three cached public reads (Job page, Company page, branding) use the `weeks` lifetime for something that was found
- [ ] "Not found" keeps the `hours` lifetime, in all three. Exactly one lifetime is set per read (Next.js's bundled docs, `cacheLife`, "Conditional cache lifetimes")
- [ ] Every action that changes what a public page shows was checked against the reads, and each one refreshes it. The list is in this ticket's comments
- [ ] The comments and the guide no longer say that an outside change takes up to an hour. They say what does show it: saving the Job or the Company in the app
- [ ] The existing end-to-end tests for changes that show at once needed no change
- [ ] `pnpm check` passes
