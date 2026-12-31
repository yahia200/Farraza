# 08: A full Job stops taking Applications

**What to build:** A Job that holds 100 Applications takes no more. Its page says so instead of showing the form, and an Applicant who is already filling it in hears it at Send, before any file uploads. Spec: "Full Jobs", stories 25 to 27, 31, 33 and 34.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The Application limit is a constant of 100 in the shared package, apart from the Edit limit. Applications of any status count, and the count goes no further than the limit
- [ ] Being full is worked out and never stored. The Job stays open, so a higher limit opens it again by itself
- [ ] The API refuses both an upload link and a submit with a 409 and a code of its own, before looking at the answers or files. The hidden field against bots answers as before
- [ ] Going over by one or two at the same moment is accepted, and submits to one Job don't wait for each other
- [ ] A full Job's page shows its title and "This job isn't taking more applications." The page for closed and unknown Jobs stays as it is, and the Company's page still lists the Job
- [ ] At Send the form shows the same sentence, also from the upload screen, and tries no other upload. The answers stay
- [ ] The answer to a submit says if the Job is now full, and the web app then refreshes the Job's page. A refusal because it is full refreshes it too
- [ ] The Applicant who fills the Job still sees "Application sent". So the refresh is the one that leaves the person's own screen alone
- [ ] A stranger can't clear another page this way: only an answer of the API that says "full" refreshes, and only that Job's page. The calls stay under today's limits per visitor
- [ ] A full Job's page is cached for hours, not a week, and exactly one lifetime is set per read
- [ ] Service specs: the 99th, 100th and 101st Application, rejected ones count, the upload link, and when a submit reports "full"
- [ ] End-to-end tests written: a form opened before the Job filled up is refused at Send without an upload, the public page then shows the message, and the last Applicant sees "Application sent". Most of the 100 Applications are made directly in the test database
- [ ] The guides for the public form and the apply page describe it, and the list of actions that change a public page includes the submit
- [ ] `pnpm check` passes
