# 10: Fewer requests for a Candidate and the overview

**What to build:** Opening a Candidate needs two API requests fewer, and Back to the overview needs one fewer while still showing fresh data. Findings A-48 and A-49, one commit each. Spec stories 38, 39, 40.

- **A-48.** The Application detail also carries the Job's Stages, its rating Criteria and the viewer's role, the way it already carries the viewer's id. The candidate page stops asking for the company list and the Job.
- **A-49.** On return, the overview replaces the current address with itself, query included and without scrolling, instead of refreshing the whole dashboard. This relies on behaviour read from Next.js's source, not its docs, so the comment and the web rules say to check it after each upgrade.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] API service tests: Stages, Criteria and role in the detail, for a recruiter and an interviewer
- [x] Opening a Candidate from the board or table sends 2 requests, down from 4 (API log, before and after)
- [x] An interviewer still sees no Move control
- [x] A company, Job or Application the person can't see still ends in "not found"
- [x] Back to the overview sends 2 requests, down from 3, and shows a colleague's change; the query and scroll position stay
- [x] The API rules describe the longer detail, and the web rules describe the overview's return, in the same commits
- [x] Request counts recorded below; if they differ from the expected ones, say so. The expected ones came from small test apps

**Release:** the API must be live before the web app. An older API does not send the Stages the new candidate page needs (ticket 17).

## Comments

**2026-12-25, implementer.** Built in `11891f3` (A-48) and `a68f39f` (A-49). The detail now also has `stages`, `ratingCriteria` and `viewerRole`, tested for a recruiter and an interviewer in `apps/api/src/pipeline/pipeline.detail.spec.ts` (seen failing first). A production build of the web app passes. No browser check and no request count was run, so those boxes stay open and "Request counts" below is empty.

**For the verifier: how to count.** The API writes no request log, so put this small proxy between the web app and the API. It prints one line per request. Save it outside the repo as `count-proxy.mjs`:

```js
import http from 'node:http';
const api = new URL(process.env.TARGET);
http.createServer((req, res) => {
  console.log(new Date().toISOString(), req.method, req.url);
  const up = http.request({ hostname: api.hostname, port: api.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.rawHeaders);
    r.pipe(res);
  });
  up.on('error', () => res.writeHead(502).end());
  req.pipe(up);
}).listen(Number(process.env.LISTEN));
```

1. Start the API on your throwaway database, as the brief's DATABASE SAFETY section says, on a free port (3101 here).
2. `TARGET=http://localhost:3101 LISTEN=3199 node count-proxy.mjs`
3. `API_URL=http://localhost:3199 pnpm --filter web build`, then `API_URL=http://localhost:3199 pnpm --filter web start` (port 3000). A variable set on the command wins over `.env.local` (`apps/web/node_modules/next/dist/docs/app/guides/environment-variables.md`, "Environment Variable Load Order").
   **Count on this production build, not `next dev`:** in development React's Strict Mode runs Effects twice, so the "seen" call and the overview's return can be sent twice.
4. Before each step wait until the proxy prints nothing for about 5 seconds, then count only the lines the step adds. The API allows 100 requests a minute per visitor, so don't rush.
5. For the "before" numbers do the same with the web app built from `11891f3^` (the commit before this ticket). It works with the new API, because the detail only gained fields.

You need one company with a Job, three or more Applications, a recruiter (or owner) and an interviewer.

**Steps.**

1. **Open a Candidate from the table, then from the board.** Load `/dashboard/<company>/jobs/<job>/candidates` as the recruiter, wait, then click a candidate not opened yet. Close the sheet, switch to the board and open another one.
   Expected each time, 2 lines: `GET .../applications/<id>` and `POST .../applications/<id>/seen`. Before: also `GET /api/companies` and `GET /api/companies/<company>/jobs/<job>`.
   Proves: `Candidate` in `candidates/[applicationId]/page.tsx` renders `CandidateDetail` without `getCompany` or `getJob`.
2. **The sheet still works.** In that sheet move the candidate to another Stage, reload, and see it kept. Under Ratings, the Criteria offered are those chosen on the Job's Settings tab. Change them there, open the candidate again: the new ones are offered.
   Proves: `application.stages` and `application.ratingCriteria` in `candidate-detail.tsx`. `CandidateMove`'s `stageId` is still `stage.id` from the server (ticket 09).
3. **Interviewer.** Open the same candidate as the interviewer.
   Expected: Stage badges and no Stage select, while rating and notes still work.
   Proves: `canMoveApplications(application.viewerRole)` in `candidate-detail.tsx`.
4. **Not found.** Load by address, each in a new tab: a company you don't belong to; a Job slug that doesn't exist; an Application id of another Job; an id that is not a UUID.
   Expected: the not-found page for the first two, and "Candidate not found" in the sheet for the last two.
   Proves: `JobPage` in the candidates layout for the first two, `getApplication` returning null for the last two.
5. **Back to the overview.** Load `/dashboard/<company>?check=1` as the recruiter in browser A, scroll down (make the window short if needed) and click a candidate under New applications. In browser B, as another Member who can manage Jobs, make a change that shows on the overview: open a draft Job, which then appears under Recent jobs. Wait for the proxy to go quiet, then press the browser's Back button in A.
   Expected, 2 lines: `GET /api/companies` and `GET /api/companies/<company>/overview`, with no `GET /api/users/me`. Before: 3 lines, `/api/users/me` included. The new Job shows without a reload, the candidate just opened is gone from New applications, the address still ends in `?check=1`, and the page is still scrolled where it was. Pressing Back once more leaves the overview, so no extra history entry was added.
   Proves: `router.replace(window.location.href, { scroll: false })` in `refresh-when-shown-again.tsx`.
6. **The next click stays cheap.** Load the overview, open Members, go back to the overview by its link, open a candidate, press Back, wait, then open Members again within 5 minutes.
   Expected: the last click adds no lines (the audit measured 2 before, 0 after, in a test app).
   Proves: the same line; `router.refresh()` emptied the browser's saved pages.
7. **"Show all".** Repeat step 5 from `/dashboard/<company>/new-applications`, which uses the same component. It needs no change from B. Expected: 2 lines, `GET /api/companies` and `GET .../overview/new-applications`, and the opened candidate is gone from the list.

**Request counts** (expected values came from small test apps; if yours differ, say so)

| Step | Expected before | Expected after | Measured before | Measured after |
|---|---|---|---|---|
| Open a Candidate, table | 4 | 2 | 4 | 2 |
| Open a Candidate, board | 4 | 2 | 4 | 2 |
| Back to the overview | 3 | 2 | 3 | 2 |
| Members after Back | 2 | 0 | 3 | 0 |

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All steps pass. In step 6 the old build sent 3 requests, not the 2 expected: `GET /api/companies`, `GET /api/users/me` and `GET .../members`.
