# 07: Applying works, and refusals are clear

**What to build:** Browser tests of the public apply page. Story 12.

- **Every question type** answered once and shown correctly to the recruiter, a Repeating group and an Attachment included.
- **Required and limited answers:** Send with one missing takes the Applicant to it with a message.
- **CV autofill:** a PDF and a DOCX fill name, email and phone. An answer the Applicant already typed isn't replaced.
- **Files:** wrong type, too large, renamed to `.pdf`, two dropped at once (the first file stays), removed, replaced.
- **An upload that fails** offers "Try again" and then works. Playwright can fail that one request itself (https://playwright.dev/docs/mock).
- **Applying twice** says "You've already applied for this job."
- **Screening rules:** one that rejects and one that flags. The Applicant sees the normal "sent" page both times; the recruiter sees the reason.
- **A closed Job** and an unknown address show the not-found page.
- **At 375 px wide**, one full submit.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [ ] Every point above
- [ ] The submit limit is seen once: the sixth try from one visitor shows the "Too many attempts" message
- [ ] Only invented CVs are used, and nothing under `test/cvs/` is read
- [ ] Passes with `--repeat-each=5`
- [ ] Seen failing for the right reason: record what was broken

## Comments
