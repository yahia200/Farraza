# 13: Storage calls have a time limit

**What to build:** When storage doesn't answer, a submit fails within about half a minute and the Applicant can try again without uploading again. Finding A-35. Spec stories 31, 32.

The storage client gets 3 seconds to connect, 10 seconds per request and 5 seconds of silence, and must fail rather than only warn. With the client's three attempts, the worst case is about 30 seconds (calculated, not measured). **A timeout is never treated as a bad file**, so nothing is deleted.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] API service test: a storage read that throws deletes nothing, neither object nor row
- [x] Local check: with storage pointed at a server that accepts connections and never answers, a submit fails in about 30 seconds; the measured time is recorded below
- [x] Once storage answers again, the same submit succeeds with the same files
- [x] A logo upload fails within the same limit, and a normal one still works

## Comments

**2026-12-25, implementer.** Built: `STORAGE_TIME_LIMITS` in `apps/api/src/storage/storage.service.ts`. The boxes are ticked from the test and the API measurements below; nothing was seen in a browser.

**Test.** `applications.service.spec.ts`, "removes nothing when the bucket does not answer...": one read throws while a bad file sits beside it, nothing is deleted, and the same submit works afterwards. The file check already behaved this way, so the test passed at once. To prove it can fail, a failed read was temporarily treated as a missing file, and the test failed.

**Measured** with the built API on port 3113, a throwaway local database, and a small proxy in front of RustFS that can stop answering. The proxy counted the connections.

| Storage | Submit | Logo upload | Attempts |
|---|---|---|---|
| Before the change: accepts and never answers | no answer after 45 s (stopped by the check) | no answer after 45 s | 1 |
| Accepts and never answers | 500 after **15.2 s** | 500 after 15.1 s | 3 |
| Sends its headers one byte a second and never finishes them | 500 after **30.1 s** | 500 after 30.1 s | 3 |
| Sends headers and part of the file, then stops | 500 after 5.0 s | not applicable | 1 |
| Answers again: the same submit, same `cvFileId` | 201 after 0.1 s | 200 | 1 |

An address that never accepts a connection failed after 9.2 s (the storage service alone, without the API).

So a fully silent bucket fails in about **15 seconds, not 30**: the 5 seconds of silence end each attempt before its 10 seconds are up. 30 seconds is the worst case, for a bucket that keeps the connection busy without answering.

**For ticket 14.** `requestTimeout` stops once the headers arrive, and the client does not try a body again. A whole read is therefore limited by 5 seconds of silence, not by a total time: a bucket that keeps sending slowly can take longer than 30 seconds.

**For the verifier (browser).** Start the API with `S3_ENDPOINT` pointing at a proxy as above, for example `http://localhost:3191`. It must pass traffic through at first, because the browser uploads through the same address.

1. On an apply page upload a CV and fill in the form. Switch the proxy to silent, then Send. Expected after about 15 seconds: the general failure message in the form, with the CV still listed and the answers kept. Proves `requestHandler: STORAGE_TIME_LIMITS` and the `default` case in `submitApplication` (`apps/web/app/actions/applications.ts`).
2. Switch the proxy back and Send again without touching the file. Expected: the application is sent. Proves that nothing was deleted (`verifyFiles` in `applications.service.ts`).
3. In company settings, choose a logo with the proxy silent and save. Expected after about 15 seconds: a failure message, and the old logo stays. Switch back and save: the new logo shows. Proves the same limits on `putPublicObject`.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

Browser steps, all pass: a submit with silent storage showed "Something went wrong. Please try again." after 15.5 seconds with everything still in the form, and was sent once storage answered. A logo save failed after 15.4 seconds, the old logo stayed, and the same save then worked.
