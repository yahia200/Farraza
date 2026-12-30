# 05: Privacy page

**What to build:** A public `/privacy` page in plain words, linked from the apply form beside the submit button and from the footer. Spec: "Logs and privacy". Story 8.

It says what is collected, that the CV is compared automatically with the Job's Requirements, that this only advises and never rejects anyone, that Screening rules on form answers can reject automatically, and who processes the data. Every statement is checked against the code; anything the code cannot answer, such as how long data is kept or whom to contact, is a question for the owner and not a guess.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] The page is reachable signed out, and works on a phone and in dark mode
- [x] `privacy` is in `RESERVED_COMPANY_SLUGS`, and the report says how to check that no company already uses it
- [x] The link on the apply form does not lose what the Applicant has filled in
- [ ] The owner has answered the open questions. Not yet: they are in the implementer's report, and the page's last section waits for them
- [x] The report says that the text still needs a legal check

`apps/web/components/Footer.tsx` had uncommitted changes by the owner on 2026-12-30. Build on them, don't replace them.
