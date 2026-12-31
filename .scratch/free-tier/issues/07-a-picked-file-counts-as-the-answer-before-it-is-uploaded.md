# 07: A picked file counts as the answer before it is uploaded

**What to build:** Groundwork for ticket 08, with nothing to see yet. The apply form holds an id that the browser makes up when a file is picked, and Send replaces it by the real file id. Files still upload at the pick. Spec: "Upload on Send", "What the form holds for a file", story 32.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Checking a file, starting to read the CV and uploading are separate steps in the code. Together they still do what they do today
- [x] The form holds the made-up id, and a separate list links it to the picked file and, once uploaded, to its real id
- [x] Send replaces each made-up id by the real one. When one is missing it stops with a message, so a made-up id never reaches the API
- [x] The replacing, and the question which files still need an upload, are pure functions in the shared package with unit tests, including a missing id
- [ ] A file that the server refuses at Send still clears its answer and leads back to its question
- [ ] Removing or replacing a file, and Autofill from the CV, work as before
- [ ] No end-to-end test needed a change
- [x] The API is not touched
- [ ] `pnpm check` passes, and the flow was checked once in the browser pane with a CV and a file question

## Comments

- `pnpm check` passes. The open boxes describe what the running page does. That was only read in the code: the browser pane check is done after the merge, and the end-to-end tests run only before a push to `main`. None of them was changed.
- A failed upload still clears the answer, as before, so Next asks for the file until "Try again" works. Ticket 08 changes that.
- `filesToUpload` in `@repo/shared` is tested, but the web app doesn't call it before ticket 08.
- One small difference: a message such as "Upload your CV to apply." now goes away when a new file passes its checks, not when its upload is done.
