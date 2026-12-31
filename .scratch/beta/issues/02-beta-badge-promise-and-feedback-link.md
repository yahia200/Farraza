# 02: Beta badge, promise and feedback link

**What to build:** People can see that Farraza is a beta and free for now, and a Member can send feedback from anywhere in the dashboard. Applicants see none of it. Spec: "Beta label", stories 35 to 40.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A small "Beta" badge shows in the landing page's header and in the dashboard's sidebar, also on a phone and with the sidebar collapsed
- [ ] No badge on a Company's public pages, the apply form or emails
- [ ] "Send feedback" shows in the sidebar near the account menu, for every role. It opens an email to the contact address with a subject
- [ ] The contact address is a required setting of the web app, read like the API's address. It is in Turborepo's list of build variables, in the environment docs and in the end-to-end settings, and the address itself is not in the code
- [ ] The landing page says "Free during the beta", that users will hear by email before limits or prices change, and that their data isn't wiped when the Beta ends. It names no date and no future price
- [ ] Yahia approved the exact text on the landing page
- [ ] Checked in the browser pane, light and dark, at phone and desktop width
- [ ] `pnpm check` passes
