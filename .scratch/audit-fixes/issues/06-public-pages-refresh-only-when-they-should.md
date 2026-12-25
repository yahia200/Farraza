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

**Status:** ready-for-agent

- [ ] Shared tests cover every row of the outcome table
- [ ] Open, close and publish follow the table; with no reply the person sees a failure message, not an error page
- [ ] Browser check: drop the API's reply after it has closed a Job; the apply page is down on the next visit
- [ ] No wide refresh is left in the web app
- [ ] Local production build: load two companies' public pages, sign in elsewhere, load them again, and the API log shows no new public requests
- [ ] `/`, `/onboarding` and the dashboard show the right person and companies after signing in, signing out and switching
- [ ] The web rules tell people to write the narrow refresh, in the same commit
- [ ] Results recorded below. The same check on Vercel is in ticket 17
