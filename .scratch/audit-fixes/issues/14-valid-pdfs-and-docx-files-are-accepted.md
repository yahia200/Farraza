# 14: Valid PDFs and DOCX files are accepted

**What to build:** A PDF with blank space before its header, and a DOCX whose list of contents sits late in the file, are accepted instead of refused and deleted. A file that really is the wrong kind is still refused with today's message. Finding A-28. Spec stories 23, 24, 25.

Two second looks, only when the first one fails:

1. Nothing recognised: accept a PDF whose header follows leading whitespace. Only a PDF may be accepted this way, because the same check guards logos.
2. A plain zip, **and** the slot allows a DOCX: read the whole file once and look again. Never more than that slot's own size limit, and one file at a time within a submit, because files are otherwise checked in parallel and would add up in memory.

**Blocked by:** 13 (same code: the submit-time file check; the whole read must have the time limit too)

**Status:** ready-for-agent

- [ ] File recognition tests: whitespace before a PDF header, whitespace before something else, a zip that is not a DOCX
- [ ] Submit tests: a DOCX recognised only on the whole read; a plain zip refused after one whole read; no whole read for an image, video or audio slot; two whole reads in one submit never overlap
- [ ] A whole read that throws deletes nothing
- [ ] A logo is never accepted through the PDF second look
- [ ] The database doc describes the second looks of the submit-time file check, in the same commit
