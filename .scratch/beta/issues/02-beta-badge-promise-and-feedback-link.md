# 02: Beta badge, promise and feedback link

**What to build:** People can see that Farraza is a beta and free for now, and a Member can send feedback from anywhere in the dashboard. Applicants see none of it. Spec: "Beta label", stories 35 to 40.

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

- [x] A small "Beta" badge shows in the landing page's header and in the dashboard's sidebar, also on a phone and with the sidebar collapsed
- [x] No badge on a Company's public pages, the apply form or emails
- [x] "Send feedback" shows in the sidebar near the account menu, for every role. It opens an email to the contact address with a subject
- [x] The contact address is a required setting of the web app, read like the API's address. It is in Turborepo's list of build variables, in the environment docs and in the end-to-end settings, and the address itself is not in the code
- [x] The landing page says "Free during the beta", that users will hear by email before limits or prices change, and that their data isn't wiped when the Beta ends. It names no date and no future price
- [ ] Yahia approved the exact text on the landing page
- [x] Checked in the browser pane, light and dark, at phone and desktop width
- [x] `pnpm check` passes

## Comments

**2026-12-31, implementation.** Built. Left: Yahia's yes to the landing page text, and the look of the badge on a phone and in the collapsed sidebar, with the other browser checks. The end-to-end tests are written but were not run.

The text to approve, under the button at the top of the landing page:

> **Free during the beta.** We'll email you before any limits or prices change, and your data stays when the beta ends.

Choices:

- **Sidebar:** a row "Farraza" with the badge above the company switcher, the badge alone when collapsed. Beside the company's name it would read as a label of the company. On a phone it shows when the sidebar is opened.
- **The promise stands once,** at the top, so that people read it before they sign up.
- **The setting is `CONTACT_EMAIL`,** without `NEXT_PUBLIC_`: the layout reads it on the server and passes it on. The dashboard's frame is prerendered, so the build fails without it, and a new address needs a new build.

For later tickets:

- 06: `contactEmail()` in `apps/web/lib/contact.ts` gives the address for "The beta is full". It is for the server only, so pass it to a client component as a prop.
- 10: set `CONTACT_EMAIL` in Vercel before the web app is released, or the build fails.

**2026-12-31, change.** "Send feedback" no longer opens an email: it opens a form, and the message is stored in the table `feedback` (`docs/db-schema/accounts.md`, §3.30). `CONTACT_EMAIL` is now read only by "Add company" and `/onboarding`, for each request, so the build no longer fails without it.

**2026-12-31, change.** Yahia had the name "Farraza" removed from the sidebar and the badge moved into the "Send feedback" button. The collapsed sidebar shows no badge now, because the button is only its icon there.
