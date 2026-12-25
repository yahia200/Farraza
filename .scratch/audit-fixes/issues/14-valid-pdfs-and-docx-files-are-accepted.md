# 14: Valid PDFs and DOCX files are accepted

**What to build:** A PDF with blank space before its header, and a DOCX whose list of contents sits late in the file, are accepted instead of refused and deleted. A file that really is the wrong kind is still refused with today's message. Finding A-28. Spec stories 23, 24, 25.

Two second looks, only when the first one fails:

1. Nothing recognised: accept a PDF whose header follows leading whitespace. Only a PDF may be accepted this way, because the same check guards logos.
2. A plain zip, **and** the slot allows a DOCX: read the whole file once and look again. Never more than that slot's own size limit, and one file at a time within a submit, because files are otherwise checked in parallel and would add up in memory.

**Blocked by:** 13 (same code: the submit-time file check; the whole read must have the time limit too)

**Status:** resolved

- [x] File recognition tests: whitespace before a PDF header, whitespace before something else, a zip that is not a DOCX
- [x] Submit tests: a DOCX recognised only on the whole read; a plain zip refused after one whole read; no whole read for an image, video or audio slot; two whole reads in one submit never overlap
- [x] A whole read that throws deletes nothing
- [x] A logo is never accepted through the PDF second look
- [x] The database doc describes the second looks of the submit-time file check, in the same commit

## Comments

**2026-12-25, implementer.** Built in `file-sniff.ts` (the PDF second look) and `verifyFiles` in `applications.service.ts` (the whole read). The boxes are ticked from tests; nothing was seen in a browser.

**Is the whole read bounded?** In size, yes: the slot's own limit, and never over 20 MB, the most any document may have. Ticket 13's limits are not enough in time: they end a silent body, but a slow one could go on for minutes. So all the whole reads of one submit share one limit of 20 seconds (`WHOLE_READS_LIMIT_MS`). Running out fails the submit and deletes nothing.

Measured with the built `StorageService` alone, on a 5 MB file from a small local server (not RustFS, and not through the API):

| Storage | Whole read |
|---|---|
| Sends everything | 0.0 s |
| Sends 64 KB, then stops | fails after 5.0 s (ticket 13's silence limit) |
| Sends 1 KB every second | fails after **20.0 s** (the new limit), and the connection is closed |

The 20 seconds start after the first look at every file, so a submit where storage is slow in both parts can take longer than half a minute: at worst about 30 + 20 seconds (calculated).

**Choices not in the spec.**
- A zip that fits in the first 64 KB is not read again: that read already held all of it.
- A question published before "one kind per question" can take documents and video up to 100 MB. There a zip over 20 MB is not read whole, and is refused as today.

**For the verifier (browser).** Make the two files from the repo root, in a folder outside the repo:

```bash
OUT=/path/outside/the/repo node --input-type=module -e "
import { writeFileSync } from 'node:fs';
import { sampleDocxCutInContentTypes, samplePdf, sampleZip } from './apps/api/src/testing/sample-files.ts';
const out = process.env.OUT;
writeFileSync(out + '/late.docx', sampleDocxCutInContentTypes(65536));
writeFileSync(out + '/blank.pdf', Buffer.concat([Buffer.from('\\r\\n'), samplePdf()]));
writeFileSync(out + '/zip.docx', sampleZip({ extraBytes: 200000 }));"
```

1. Apply with `blank.pdf` as the CV. Expected: the application is sent. Proves `isPdfAfterBlankSpace` in `file-sniff.ts`.
2. Apply with `late.docx`. Expected: sent, and the candidate's CV shows "Ada Lovelace". Proves the second `checkObject` call in `verifyFiles`.
3. Apply with `zip.docx`. Expected: "That file isn't really a PDF or DOCX. Upload your CV as a PDF or DOCX file." on the CV. Proves that the whole read still refuses a plain zip.
4. In company settings, choose `blank.pdf` renamed to `logo.png`. Expected: refused, and the old logo stays. The browser may refuse it before the API does; the API side is tested in `companies.service.spec.ts`.

### Review fix: one limit of 30 seconds for the whole file check

The 20 seconds for the whole reads started after the first looks, so a submit could take about 50 seconds with slow storage, and the spec says about half a minute. `WHOLE_READS_LIMIT_MS` is now `FILE_READS_LIMIT_MS`: 30 seconds for the first looks and the whole reads together, started before the first look. This replaces the 20 seconds and the "30 + 20 seconds" above. Running out still fails the submit and deletes nothing. Proved by the "when the bucket is slow" tests in `applications.service.spec.ts`, with a bucket that never answers, one that uses the time up over both reads, and one that is slow but in time.

Measured with the built `StorageService` alone against a local server that accepts connections and never answers (three first looks at once): with a limit of 12 seconds all three ended after 12.0 s, in the middle of the client's retries, so the limit reaches those too; with 30 seconds they ended after 15.1 s, on the client's own limits. Not measured: a slow bucket through the whole API.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

Browser steps, all pass: `blank.pdf` and `late.docx` were accepted, and the preview of the second shows "Ada Lovelace". `zip.docx` was refused with the expected text. A PDF named `.png` was refused as a logo and the old logo stayed. The refusal says "900 KB or less" while the field says "up to 2 MB" (ledger A-63).
