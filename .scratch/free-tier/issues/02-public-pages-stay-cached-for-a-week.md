# 02: Public pages stay cached for a week

**What to build:** A visit to a public page that didn't change no longer wakes the database every hour, only about once a week. Edits still show at the next load. Spec: "Public pages", stories 3, 9 and 10.

**Blocked by:** 01 (the hourly refresh hides the missed ones that 01 fixes)

**Status:** ready-for-agent

- [x] The three cached public reads (Job page, Company page, branding) use the `weeks` lifetime for something that was found
- [x] "Not found" keeps the `hours` lifetime, in all three. Exactly one lifetime is set per read (Next.js's bundled docs, `cacheLife`, "Conditional cache lifetimes")
- [x] Every action that changes what a public page shows was checked against the reads, and each one refreshes it. The list is in this ticket's comments
- [x] The comments and the guide no longer say that an outside change takes up to an hour. They say what does show it: saving the Job or the Company in the app
- [ ] The existing end-to-end tests for changes that show at once needed no change
- [x] `pnpm check` passes

## Comments

**One box is open** ("The existing end-to-end tests"): no test was changed, only a comment in `support/public-pages.ts`, but the suite was not run. It runs only before a push to `main`. The two lifetime boxes are ticked from reading the code against the Next.js docs, as the spec asks.

**What the public reads show:** the Company's name, address, logo and color; of its open Jobs the title, address and description; on a Job's page also the CV setting and questions of the latest published form. All of it comes from the rows of the Company, the Job, its stages and its form versions.

**Actions that change it, and what refreshes them.** "Any outcome" means every outcome except a clear refusal.

| Server Action | API route | Refreshes |
| --- | --- | --- |
| `updateJob` | `PATCH .../jobs/:jobSlug` | The Job's page and the Company's list, after any outcome |
| `openJob`, `closeJob` | `POST .../jobs/:jobSlug/open`, `/close` | The same |
| `publishForm` | `POST .../form/publish` | The Job's page, after any outcome. The list shows nothing of the form |
| `updateCompanySettings` | `PATCH /companies/:companySlug` | Every public page of the Company, after any outcome. Also when a link replaces or removes an uploaded logo |
| `uploadCompanyLogo` | `PUT /companies/:companySlug/logo` | The same |
| `createCompany`, `addCompany` | `POST /companies` | Every public page of the new address, after a success only. After a lost reply an earlier "not found" stays for about an hour, because the address is not known |

**Actions that change nothing public, so they refresh nothing:**

- `createJob`: a new Job is a draft, and its address stays "not found" until it is opened, which refreshes it. The API makes the six stages here, and no route changes them later.
- `saveFormDraft`, and the draft that `publishForm` saves first: only a published version is read.
- `saveHighlightedQuestions`, `saveRatingCriteria`, `saveScreeningRules`, `saveRequirements` and the Re-check. The API reads the rules and Requirements together with the open Job, but leaves them out of its answer.
- `submitApplication` and `createUpload`. No number of Applications closes a Job today. The planned limit of 200 would, so it must refresh the Job's page and the list.
- Notes, moves, ratings, seen marks and reviews; members; sign-up, sign-in, sign-out, Google sign-in, email verification and password reset.

No route deletes a Company or a Job, or changes an address.

**Not covered by a refresh:** a call straight to the API, a script or a change in the database; and an action that is stopped before it gets a reply or an error (a host's time limit), because the refresh comes after the call. Saving the Job or the Company in the app shows the change.

**Open: a stranger can still clear a Company's cached pages.** Checked with Node's `fetch`, Next.js's cookie reader and a bare Node server, not in the running apps. Not fixed here:

1. **A status that is not on the list of refusals.** `updateJob`, `openJob` or `closeJob` with the Company's address and a made-up Job address of 20,000 characters gets a 431 from Node before any sign-in check. That clears the Company's list. A session cookie of about 16 KB gets the same 431, if the web server's host lets it through, and then clears every public page of the Company. By `refreshesPublicPages`, 405, 414, 415, 421 and 422 refresh too.
2. **A cookie that `Headers` accepts and `fetch` refuses.** `__Host-sid=a%01b` (also `%7F`) passes `requestOptions`, then `fetch` throws "invalid cookie header" before it sends anything. `apiFetchOrNoReply` takes that for a lost reply. With `updateCompanySettings` it clears every public page of the Company.
