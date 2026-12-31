# 03: Lower file size limits

**What to build:** A file question can allow at most 25 MB for video and 10 MB for documents and images. Forms that are already published keep working with the limits they show. Spec: "File size limits", stories 11 to 18.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] The highest sizes are 25 MB for video, 10 MB for documents and 10 MB for images. Audio (25 MB) and the CV (5 MB) don't change
- [x] A new video question starts at 25 MB, and the form builder shows the new ranges
- [x] Saving a draft that allows more is refused with the allowed range, on the question it is about
- [x] A published form version that allows more still takes the larger files, at the upload and at Send
- [x] The API's second look at some Word files at Send has its own fixed limit of 20 MB and no longer follows the document limit. Service spec: a Word file of 10 to 20 MB that is only recognised by reading all of it is accepted on an older form version that allows it
- [x] Unit tests in the shared package: each kind at its limit and one above
- [x] Demo data and tests that use 100 MB for video use the new limit, except tests about older published forms
- [x] `pnpm check` passes

## Comments

- The Word file check at Send has its own `WHOLE_DOCX_READ_MAX_BYTES` (20 MB) in `apps/api/src/applications/applications.service.ts`. With the lower limits and without it, the new specs with Word files of 12 and 19 MB failed.
- Only a Word file whose `[Content_Types].xml` is cut by the first 64 KiB read needs that second look. The sample file for the specs (`sampleDocxCutInContentTypes`) can now be made larger after that entry.
- Publishing does not check the sizes of a stored draft again, as before. The form builder does check them before it publishes, so an older draft can get through only by calling the API directly.
- The ranges in the form builder come from the shared package. They were checked by reading the code and by the unit tests, not in a browser. The end-to-end tests were not run.
