# 08: A full Job stops taking Applications

**What to build:** A Job that holds 100 Applications takes no more. Its page says so instead of showing the form, and an Applicant who is already filling it in hears it at Send, before any file uploads. Spec: "Full Jobs", stories 25 to 27, 31, 33 and 34.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Application limit is a constant of 100 in the shared package, apart from the Edit limit. Applications of any status count, and the count goes no further than the limit
- [x] Being full is worked out and never stored. The Job stays open, so a higher limit opens it again by itself
- [x] The API refuses both an upload link and a submit with a 409 and a code of its own, before looking at the answers or files. The hidden field against bots answers as before
- [x] Going over by one or two at the same moment is accepted, and submits to one Job don't wait for each other
- [x] A full Job's page shows its title and "This job isn't taking more applications." The page for closed and unknown Jobs stays as it is, and the Company's page still lists the Job
- [x] At Send the form shows the same sentence, also from the upload screen, and tries no other upload. The answers stay
- [x] The answer to a submit says if the Job is now full, and the web app then refreshes the Job's page. A refusal because it is full refreshes it too
- [x] The Applicant who fills the Job still sees "Application sent". So the refresh is the one that leaves the person's own screen alone
- [x] A stranger can't clear another page this way: only an answer of the API that says "full" refreshes, and only that Job's page. The calls stay under today's limits per visitor
- [x] A full Job's page is cached for hours, not a week, and exactly one lifetime is set per read
- [x] Service specs: the 99th, 100th and 101st Application, rejected ones count, the upload link, and when a submit reports "full"
- [x] End-to-end tests written: a form opened before the Job filled up is refused at Send without an upload, the public page then shows the message, and the last Applicant sees "Application sent". Most of the 100 Applications are made directly in the test database
- [x] The guides for the public form and the apply page describe it, and the list of actions that change a public page includes the submit
- [x] `pnpm check` passes

## Comments

Built on 2026-12-31. The end-to-end tests are written (`apps/e2e/tests/full-job.spec.ts`) but **not run**: they run when pushing to `main`. The three open boxes are built but nobody has seen them in a running app yet: they need the browser check on `feat/beta`, as does the cached page changing when a Job fills up. That the last Applicant keeps "Application sent" rests so far on Next.js's docs and its installed code. The API and the test helper were tried on a scratch Postgres database: the 99th to 101st Application, an upload link, and two at once at 99.

Choices:

- **The refresh is `revalidateTag(tag, { expire: 1 })`**, the one already used after a lost reply. `updateTag` renders the sender's page again, and `'max'` would still show the form to the next visitor, however late.
- **`full` is only in the answer to a submit when it is true**, so the hidden field's answer looks like any other.
- **The count after a submit comes after the commit** and can't fail the submit. If it fails, the next refused Applicant refreshes the page.
- **The API counts in `ApplicationsRepository.countApplicationsUpTo`**, a copy of the Edit limit's query in `JobsRepository`: each feature has its own repository, and `JobsModule` exports only its service. (After the review, the query itself is written once, in `common/application-counts.ts`, and both repositories call it.)
- **The full page leaves out the Job's description**, because the spec names only the title and the sentence.
- Someone who already applied and sends again to a full Job reads that it is full, not "You've already applied": the check comes first.

For later tickets:

- 09: `APPLICATION_LIMIT` is in `packages/shared/src/application-limit.ts`; the rule for "87 of 100" fits there. `fillJob(job, total)` (`apps/e2e/support/fill-job.ts`) fills a Job in the test database.
- Refusals with a code: the API's body is `{ message, errorCode }`, and `ApiErrorBody.errorCode` (`apps/web/lib/api.ts`) reads it. (This was `code` until ticket 04 gave every refusal the same field.)
- 10: no new variable and no schema change. Jobs that hold 100 or more are full as soon as this ships, and their cached pages keep the form until the first refused Send, or up to a week.
