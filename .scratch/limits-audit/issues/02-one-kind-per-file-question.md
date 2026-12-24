# 02: One kind per file Question

**What to build:** The add-question menu offers Document, Image, Video and Audio. A file Question accepts exactly one of them, with that kind's own suggested and maximum size (Document 5/20 MB, Image 10/20, Video 100/100, Audio 10/25). It stays one question type holding a list of kinds. Spec stories 4-13.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The menu offers the four file choices, and the kind can still be switched on the Question
- [ ] A Question with no kind or more than one kind is refused
- [ ] Each kind accepts its maximum and refuses 1 MB more, with a message naming the allowed range
- [ ] Switching kind updates a size the recruiter never changed, and keeps one they did
- [ ] Length limits for video and audio behave as before
- [ ] The Applicant sees the kind and size the Question takes
- [ ] Shared package tests cover every kind; database documentation is updated
- [ ] Seed scripts still produce valid forms
