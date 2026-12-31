# 03: Lower file size limits

**What to build:** A file question can allow at most 25 MB for video and 10 MB for documents and images. Forms that are already published keep working with the limits they show. Spec: "File size limits", stories 11 to 18.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The highest sizes are 25 MB for video, 10 MB for documents and 10 MB for images. Audio (25 MB) and the CV (5 MB) don't change
- [ ] A new video question starts at 25 MB, and the form builder shows the new ranges
- [ ] Saving a draft that allows more is refused with the allowed range, on the question it is about
- [ ] A published form version that allows more still takes the larger files, at the upload and at Send
- [ ] The API's second look at some Word files at Send has its own fixed limit of 20 MB and no longer follows the document limit. Service spec: a Word file of 10 to 20 MB that is only recognised by reading all of it is accepted on an older form version that allows it
- [ ] Unit tests in the shared package: each kind at its limit and one above
- [ ] Demo data and tests that use 100 MB for video use the new limit, except tests about older published forms
- [ ] `pnpm check` passes
