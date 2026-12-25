# 01: Failed page reads offer "Try again"

**What to build:** When a page can't be loaded, the person sees a Farraza message with "Try again", not the framework's own error page. Inside the dashboard the sidebar stays, so they can go somewhere else. When the dashboard's own frame or a public page fails, a page at the app's root shows the same message. Finding A-21. Spec stories 9, 10, 11.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A failed read inside the dashboard shows the message and keeps the sidebar usable
- [ ] With the whole API down, a dashboard page and an uncached public page both show the root message
- [ ] "Try again" uses the installed Next.js version's `retry` prop, and the page loads once the API is back
- [ ] Neither page shows technical details
- [ ] Browser check with the API stopped, then with the browser offline; results recorded below
- [ ] The web rules describe the two error pages, in the same commit
