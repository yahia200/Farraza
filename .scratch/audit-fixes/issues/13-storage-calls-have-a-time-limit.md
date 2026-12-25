# 13: Storage calls have a time limit

**What to build:** When storage doesn't answer, a submit fails within about half a minute and the Applicant can try again without uploading again. Finding A-35. Spec stories 31, 32.

The storage client gets 3 seconds to connect, 10 seconds per request and 5 seconds of silence, and must fail rather than only warn. With the client's three attempts, the worst case is about 30 seconds (calculated, not measured). **A timeout is never treated as a bad file**, so nothing is deleted.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] API service test: a storage read that throws deletes nothing, neither object nor row
- [ ] Local check: with storage pointed at a server that accepts connections and never answers, a submit fails in about 30 seconds; the measured time is recorded below
- [ ] Once storage answers again, the same submit succeeds with the same files
- [ ] A logo upload fails within the same limit, and a normal one still works
