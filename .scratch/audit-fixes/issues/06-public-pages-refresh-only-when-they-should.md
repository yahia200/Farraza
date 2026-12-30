# 06: Public pages refresh when they should, and only then

**What to build:** Opening, closing or publishing a Job updates its public pages even when the API's reply was lost. One company's sign-ins and saves no longer clear every other company's cached public pages. Findings A-43 and A-47. Spec stories 21, 22, 36, 37.

**Both ship together, A-43 first.** Today an unrelated sign-in hides A-43 by accident; with A-47 alone, a stale page would last an hour or more.

A-43: whether to refresh is a pure function in the shared package:

| Outcome | Refresh the public pages? |
|---|---|
| Success, 409, any 5xx, no reply | Yes |
| 400, 401, 403, 404, 429 | No |

Leaving out 404 and 429 stops anyone from clearing another company's page by calling the action with its address. When there is no reply, the action refreshes and then **returns** a failure instead of throwing.

A-47: all 18 wide refreshes become a refresh of the dashboard's route group only. Actions that change a public page keep refreshing it by its own tag.

**Blocked by:** 05 (same files: the Job and company actions)

**Status:** resolved

- [x] Shared tests cover every row of the outcome table
- [x] Open, close and publish follow the table; with no reply the person sees a failure message, not an error page
- [x] Browser check: drop the API's reply after it has closed a Job; the apply page is down on the next visit
- [x] No wide refresh is left in the web app
- [x] Local production build: load two companies' public pages, sign in elsewhere, load them again, and the API log shows no new public requests
- [x] `/`, `/onboarding` and the dashboard show the right person and companies after signing in, signing out and switching
- [x] The web rules tell people to write the narrow refresh, in the same commit
- [x] Results recorded below. The same check on Vercel is in ticket 17

## Comments

Built. The shared tests (`packages/shared/src/public-refresh.test.ts`) cover every row of the table. The actions have no automated test (the spec allows none in the web app), and **nothing below has been seen in the real app yet**, so the other boxes are open.

### How the refresh is done after a lost reply

`updateTag` also renders the person's current page again, inside the action's own response. When there was no reply because the API is down, that render fails too: the person gets an error page instead of the message, and loses an open form builder. So after a 5xx or no reply the tags are expired with `revalidateTag(tag, { expire: 1 })`, which leaves the screen alone (`apps/web/node_modules/next/dist/docs/app/api-reference/functions/revalidateTag.md`, "Client cache behavior"). The old public page can be served for up to one second more.

### Measured in a throwaway app

A small production build of Next.js 16.5.3 with two public pages (`'use cache: remote'`, one tag each) and a dashboard group. It is **not** the web app and not Vercel.

| Refresh | Public page 1 | Public page 2 | Current page rendered again | Browser cache cleared |
|---|---|---|---|---|
| `revalidatePath('/', 'layout')` | read again | read again | yes | yes |
| `revalidatePath('/(dash)', 'layout')` | cached | cached | yes | yes |
| `updateTag` of page 1 | read again | cached | yes | yes |
| `revalidateTag` of page 1, `{ expire: 1 }`, 1.2 s later | read again | cached | no | no |
| `updateTag` of page 1, API down | read again | cached | **yes, as an error** | yes |
| `revalidateTag` of page 1, `{ expire: 1 }`, API down | read again | cached | no | no |

### Steps for the browser check

**Dropping a reply.** Save this outside the repo as `lose-reply.mjs`. It sends the call on, waits for the API's answer, then drops it. Start the web app with `API_URL=http://localhost:3199` on the command (it wins over `.env.local`: `environment-variables.md`, "Environment Variable Load Order").

```js
// API=http://localhost:3101 PORT=3199 LOSE='/(open|close|publish)$' [STATUS=502] node lose-reply.mjs
import http from 'node:http';
const { API, PORT, LOSE, STATUS } = process.env;
http.createServer((req, res) => {
  const target = new URL(req.url, API);
  const lose = req.method === 'POST' && new RegExp(LOSE).test(target.pathname);
  const up = http.request(target, { method: req.method, headers: req.headers }, (reply) => {
    console.log(req.method, target.pathname, reply.statusCode, lose ? 'REPLY DROPPED' : '');
    if (!lose) return void (res.writeHead(reply.statusCode, reply.headers), reply.pipe(res));
    reply.resume(); // the API has finished its work by now
    STATUS ? res.writeHead(Number(STATUS)).end('{}') : req.socket.destroy();
  });
  up.on('error', () => req.socket.destroy());
  req.pipe(up);
}).listen(PORT);
```

"The public page" is `/{companySlug}/{jobSlug}` in a private window. Load it twice before each step, so it is cached, and wait two seconds after the step before loading it again.

| # | Do | Expect | Proves |
|---|---|---|---|
| 1 | Reply dropped. Close an open Job | Toast "Couldn't change the job's status", with "This may have worked. Reload the page and check before you try again." No error page. The public page is now "not found", and the Job is gone from `/{companySlug}`. After a reload the dashboard says Closed | `changeStatus` in `app/actions/jobs.ts`: `refreshAfterStatusChange` and the `!response` line; the `revalidateTag` branch in `lib/public-jobs.ts` |
| 2 | Reply dropped. Reopen it | The same toast; the public page and the listing show the Job again | the same lines |
| 3 | Reply dropped. Change a question, save the draft, then Publish | A toast with the same message, the questions still on screen, and the public form has the new question | `publishForm` in `app/actions/forms.ts`: `refreshAfterPublish` and the `!response` line |
| 4 | As 1, with `STATUS=502` on the proxy | Toast "Something went wrong. Please try again."; the public page is "not found" | the 5xx row, `refreshesPublicPages` |
| 5 | Without dropping. Open the Job's page in two tabs, close it in A, then in B | B's toast has the API's reason (409), and B's page now shows Closed | the 409 row, the `updateTag` branch |
| 6 | Stop the API. Close an open Job, and publish a saved draft | The "may have worked" toast each time; the page and the questions stay, no error page | the `revalidateTag` branch |
| 7 | Without dropping. Close, reopen and publish as usual | Success toasts, and the public page follows each time | the success row |

**Other companies' pages stay cached (production build: `pnpm --filter web build`, then `start`).** Run the proxy with `LOSE='^$'`, so it drops nothing and its output is the log of requests.

| # | Do | Expect | Proves |
|---|---|---|---|
| 8 | Load the listing and an apply page of companies A and B twice | `/api/public/` requests on the first load only | the starting point |
| 9 | In another browser: sign up, sign in, sign out, reset a password, sign in with Google. As company A: create a Job, save a draft, add a Member, change a role, remove a Member. Load the four pages after each | No new `/api/public/` request (a brand new company's own pages are the exception) | the 18 `revalidatePath(DASHBOARD_ROUTE, 'layout')` calls |
| 10 | As A: change the color, then edit the open Job's title | New requests for A's pages only, showing the change | `refreshBranding`, `updateJob`: public pages still refresh by tag |

**The right person is shown.** Same tab throughout, using links rather than reloads.

| # | Do | Expect | Proves |
|---|---|---|---|
| 11 | On `/`, signed out: "Login". Sign in, go to `/` | "Dashboard" on the button; the sidebar has this person and their companies | any `revalidatePath` clears the browser's cache |
| 12 | Sign out, go to `/`. Sign in as someone else | "Login", then the second person and only their companies | `signOut`, `signIn` |
| 13 | Sign up as a new person | `/onboarding` is theirs; after creating a company the sidebar lists it | `signUp`, `postCompany` |
| 14 | On `/onboarding` as a person with no company, have an owner add them, then "Check again" | It goes to that company's dashboard | `checkMembership` |
| 15 | Add a second company, switch between the two, rename one, leave the other | The switcher and the pages follow each time | `postCompany`, `refreshBranding`, `removeMember` |
| 16 | Open a verification link while signed in | The reminder in the dashboard is gone | `verifyEmail` |

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All steps pass except Google sign-in, which was not tried. After the first load of four public pages (6 API requests), none of these caused another: sign up, sign out, sign in, a password reset, a new Job, a saved draft, and adding, changing and removing a Member. A color change and a new Job title caused requests for that company's pages only. With a dropped reply or a 502, Close, Reopen and Publish still updated the public page within about 2 seconds.
