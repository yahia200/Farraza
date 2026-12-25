# 02: Sign-in and onboarding forms say when a call failed

**What to build:** Sign-in, sign-up, forgot password, reset password, and onboarding's "Check again" and "Create company" show a message in the form when the call itself fails, and keep what the person typed. For creating a company the message is: "This may have worked. Reload the page and check before you try again." Findings A-27 (these pages) and A-38 (company). Spec stories 15, 16, 17, 19.

These pages have no toasts, so the message goes in the form. Several of these actions succeed through a redirect, which arrives as a thrown error: framework signals must be rethrown **first** in every `catch`.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Each of the six actions shows a message in the form when the call fails, and the form can be sent again
- [x] What the person typed is still there
- [x] "Check again" keeps the page when it fails
- [x] A failed company creation shows the A-38 message word for word
- [x] A session that has ended leads to sign-in, not to a connection error
- [x] Sign-in, sign-up and creating a company still redirect without flashing an error
- [x] Browser check of every action with the API stopped, then with the browser offline; results recorded below

## Comments

Built, following ticket 03. Type check, lint, shared tests and API tests pass. There is no automated test: the spec allows none in the web app, and nothing here is logic that belongs in the shared package. **Nothing below has been seen in a browser yet**, so every box is still open.

Read in the installed Next.js source (`apps/web/node_modules/next/dist/client/components/router-reducer/reducers/server-action-reducer.js`): a Server Action that redirects rejects its promise with a redirect error, which `unstable_rethrow` throws on. That is why it is the first line of each `catch`.

On "Reset password", the "Ask for a new link" link is left out when the call itself failed: that failure says nothing about the emailed link. It still shows with every answer from the API.

### Steps for the browser check

Load each page **before** breaking the connection. Do rounds 1 and 2 for every row, then rounds 3 and 4.

- **Round 1:** stop the API (not Docker), keep the web app running.
- **Round 2:** API running, browser set to offline in DevTools (Network, Offline).

In both rounds the page must stay, the spinner must stop, and after the connection is back the same button must work without reloading (for "Create company", reload first, as the message says).

| Action | Do | Expect | Proves |
|---|---|---|---|
| Sign in | `/sign-in`, signed out: type email and password, Sign in | In the form: "We couldn't sign you in. Check your connection and try again."; both fields keep their text | `sign-in-form.tsx`, `catch` in `onSubmit` |
| Sign up | `/sign-up`, signed out: name, new email, password, submit | "We couldn't create your account. Check your connection and try again."; all three fields keep their text | `sign-up-form.tsx`, `catch` in `onSubmit` |
| Forgot password | `/forgot-password`: type an email, Send me a link | "We couldn't send the link. Check your connection and try again."; the email stays; "Check your email" does not show | `forgot-password-form.tsx`, `catch` in `onSubmit` |
| Reset password | Open a real reset link (without `SMTP_URL` the email is in the API log), type a password, submit | "We couldn't set your password. Check your connection and try again.", **without** "Ask for a new link"; the password stays | `reset-password-form.tsx`, `catch` in `onSubmit` and the `CALL_FAILED_MESSAGE` condition |
| Create company | `/onboarding` as a User with no company: "I'm setting up my company", type a name, Create company | "This may have worked. Reload the page and check before you try again."; the name stays | `onboarding-choice.tsx`, `catch` in `CreateCompanyForm` |
| Check again | Same page, "I'm joining my team", Check again | "We couldn't check if you've been added. Check your connection and try again."; the page and the chosen card stay, no error page | `onboarding-choice.tsx`, `catch` in `JoinInstructions` |

Also open a used or invalid reset link with the API running and submit: the message must still end with "Ask for a new link".

**Round 3, ended session** (API running, online). Load `/onboarding`, delete the API's session cookie in DevTools (Application, Cookies), then press Create company; repeat for Check again. Expect the sign-in page, with no message on the way. Proves `unstable_rethrow(error)` in both. The four auth forms need no session.

**Round 4, redirects that mean success** (API running, online). Expect no message, not even for a moment:

- Sign up: lands on `/onboarding`.
- Create company: lands on the new company's dashboard.
- Sign in: lands on the dashboard.
- Reset password with a working link: lands on the dashboard.
- Check again after an admin added this User: lands on the dashboard.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All four rounds pass for the six actions, with the API stopped and with the browser offline, and also the review fix for "Sign out" on onboarding. A used reset link still ends with "Ask for a new link". A create whose reply is a 504 after the API did the work shows the A-38 message, and the company is there after a reload. Not tried: Google sign-in.

### Review fix: "Sign out" on the onboarding page

It was a `<form action={signOut}>`, so a failed call replaced the page with the error page. It now uses the same code as the dashboard's account menu (`useSignOut` in `apps/web/components/auth/use-sign-out.ts`). The onboarding page has no toasts, so the message shows under the button (`apps/web/components/onboarding/not-you.tsx`). Not seen in a browser yet.

Steps, on `/onboarding` as a User with no company:

| Do | Expect | Proves |
|---|---|---|
| Look at "Not {name}? Sign out" before pressing anything, at 1280 and 375 wide | The same look as before the change: one line, centered, "Sign out" as a link | the markup in `not-you.tsx` |
| Stop the API, Sign out. Repeat with the API running and the browser offline | The page stays. Under the button: "Couldn't sign you out", "You may still be signed in. Check your connection and try again." | the `catch` in `useSignOut`, `setFailure` in `not-you.tsx` |
| Bring the connection back, Sign out again without reloading | The message goes, then the sign-in page, with no message on the way | `unstable_rethrow(error)` in `useSignOut` |
| In the dashboard: repeat the "Sign out" row of ticket 03 | The same toast as before | the `useSignOut` call in `nav-user.tsx` |
