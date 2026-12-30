# 01: Failed page reads offer "Try again"

**What to build:** When a page can't be loaded, the person sees a Farraza message with "Try again", not the framework's own error page. Inside the dashboard the sidebar stays, so they can go somewhere else. When the dashboard's own frame or a public page fails, a page at the app's root shows the same message. Finding A-21. Spec stories 9, 10, 11.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] A failed read inside the dashboard shows the message and keeps the sidebar usable
- [x] With the whole API down, a dashboard page and an uncached public page both show the root message
- [x] "Try again" uses the installed Next.js version's `retry` prop, and the page loads once the API is back
- [x] Neither page shows technical details
- [x] Browser check with the API stopped, then with the browser offline; results recorded below
- [x] The web rules describe the two error pages, in the same commit

## Comments

Built on 2026-12-25. `PageLoadFailed` (`apps/web/components/page-load-failed.tsx`) is the message; `app/(dashboard)/error.tsx` and `app/error.tsx` place it. Type-check, lint and a production build pass. Nothing below has been run in a browser yet, so those boxes stay open.

### Expect this when the browser is offline

Read from the installed Next.js source, not tested: when the browser itself has no connection, a link or "Try again" ends in a normal page load, so the **browser's own offline page** shows, not ours (`node_modules/next/dist/client/components/router-reducer/fetch-server-response.js`, the `catch` that returns the address). Our pages cover the API being down. Changing this needs Next.js's experimental `useOffline` option (`docs/app/api-reference/config/next-config-js/useOffline.md`), which is the owner's decision.

### Steps for the verifier

Use a production build (`next build`, `next start` on port 3000): in development Next.js also draws its own error overlay on top. Sign in first, as a Member of a company with a Job. "Stop the API" means the API process, not Docker.

| # | Do | Expect | Proves |
|---|---|---|---|
| 1 | API running: open the company overview. Stop the API. Click Members in the sidebar | "We couldn't load this page" in the content area; the sidebar, company switcher and account menu still there | `app/(dashboard)/error.tsx` |
| 2 | Start the API, wait until it answers, press Try again | The Members page loads without a full page reload | `retry` in `page-load-failed.tsx` |
| 3 | Repeat 1. Start the API, then click Jobs in the sidebar instead | The Jobs page loads; the message is gone | The boundary resets on a new path |
| 4 | Repeat 1. With the API still stopped, press Try again | The same message, now on the whole page without the sidebar: `retry` also reads the sidebar's data again. Start the API and press Try again: the dashboard is back, sidebar included | `app/error.tsx`, `retry` |
| 5 | API stopped: load `/dashboard/{company}` in a new tab | The message on the whole page, no sidebar, not Next.js's own page | `app/error.tsx` |
| 6 | API stopped: open `/{company}` and `/{company}/{job}` for a company not opened since the build (an uncached page) | The same whole-page message. Start the API, press Try again: the page loads in the company's color | `app/error.tsx` |
| 7 | API stopped: open a candidate from a loaded board | The message in the content area in place of the board; the sidebar stays | `app/(dashboard)/error.tsx` |
| 8 | In 1, 5 and 6, read the whole screen | No status code, "digest", stack or English error from the code | `PageLoadFailed` takes only `retry` |
| 9 | API running, DevTools Network set to Offline: click a sidebar link; go back online and reload | The browser's offline page (see above); after the reload the page loads | Next.js behaviour, no code of ours |
| 10 | Look at 1 and 5 in dark mode and at 375 px wide | Readable, centred, nothing cut off; the message fades in, the button shows a spinner while it works | `page-load-failed.tsx` |

Also check nothing changed for expected answers: an unknown company under `/dashboard/` still shows "not found", and a signed-out visit to `/dashboard` still goes to sign-in.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All steps pass. With the API stopped, a click in the sidebar shows "We couldn't load this page" and the sidebar stays (also at 375 wide); "Try again" loads the page without a full reload; another link clears the message. When the layout itself fails, and on an uncached company or Job page, the message fills the page and "Try again" recovers. No technical details on any of them. An unknown company still ends in "not found", and a signed-out visitor still goes to sign-in.

Offline (browser), a click ends in Chrome's own offline page, because Next.js falls back to a full page load. Back online, a reload works.
