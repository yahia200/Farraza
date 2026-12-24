# 04: No API call for signed-out visitors

**What to build:** With no session cookie, the web app treats the visitor as signed out without asking the API, both for the current user and for their companies. Spec stories 29-31.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Loading the landing page signed out makes no API request and shows Login
- [ ] A signed-in User still sees Dashboard
- [ ] A dashboard address opened signed out still redirects to sign-in
- [ ] A present but stale cookie still goes to the API
- [ ] Checked by hand in the browser
