# 07: Higher limit for public page reads

**What to build:** Public pages stay up for Applicants while someone tries made-up addresses. The three public page reads (company, branding, Job) get their own limit of 1,000 requests per minute per route, up from 100. Finding A-36. Spec story 33.

The API counts all public page reads as one visitor, so one script can use up the limit for everyone. This raises the bar; it does not stop a larger script.

**Blocked by:** 06 (the spec's order: with the wide refresh still there, a blocked minute also takes down pages that were cached)

**Status:** ready-for-agent

- [ ] The three reads allow 1,000 requests per minute per route
- [ ] Uploads and submits keep their limits
- [ ] Local check: after more than 100 made-up addresses in a minute, a real uncached page still loads; result recorded below
- [ ] The API rules state the new limit, in the same commit

No automated test: it is a single route setting (spec, Testing Decisions).
