# 03: Dashboard actions say when a call failed

**What to build:** Changing a Member's role, removing a Member, signing out, saving Job details, creating a Job, adding a Member and the add-company wizard say so when the call itself fails. The page stays, and so does what the person typed. For creating a Job or a company the message is: "This may have worked. Reload the page and check before you try again." Findings A-27 (dashboard, without the form builder) and A-38. Spec stories 13, 14, 17, 18, 19.

Use each screen's existing toast or form message, following the Job status buttons. Framework signals are rethrown **first**, because sign-out and creating a company succeed through a redirect. The form builder is ticket 04.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Every action above shows a message when the call fails, and the page is not replaced
- [x] What the person typed is still there, and the form can be sent again
- [x] A failed Job or company creation shows the A-38 message word for word
- [x] A session that has ended leads to sign-in, not to a connection error
- [x] Sign-out and creating a company still redirect without flashing an error
- [x] Browser check of every action with the API stopped, then with the browser offline. Each message is actually seen, not hidden behind an open dialog or sheet; results recorded below

## Comments

Built. Type check, lint, shared tests and API tests pass. There is no automated test: the spec allows none in the web app, and nothing here is logic that belongs in the shared package. **Nothing below has been seen in a browser yet**, so every box is still open.

### Steps for the browser check

Sign in as an owner with one company, at least one Job and a second Member. Load each page **before** breaking the connection. Do rounds 1 and 2 for every row, then rounds 3 and 4.

- **Round 1:** stop the API (not Docker), keep the web app running.
- **Round 2:** API running, browser set to offline in DevTools (Network, Offline).

In both rounds, look at the screen, not only the DOM. The page must stay, the spinner must stop, and after the connection is back the same button must work without reloading (for the two creates, reload first, as the message says).

| Action | Do | Expect | Proves |
|---|---|---|---|
| Change a role | Members, "..." on the other Member, Change role | Toast "Couldn't change the role", "Check your connection and try again."; the table shows the old role | `member-actions.tsx`, `catch` in `onRoleChange` |
| Remove a Member | Same menu, Remove, confirm | The dialog closes; toast "Couldn't remove the member"; the row is still there | `member-actions.tsx`, `catch` in `onRemove` |
| Sign out | Account menu in the sidebar, Sign out. Repeat at phone width, where the sidebar is a sheet | Toast "Couldn't sign you out", above the sheet; still on the page | `nav-user.tsx`, `catch` in `onSignOut` |
| Save Job details | Paste a description longer than the screen, change the title, scroll down, Save changes | Toast "Couldn't save the job", visible at the bottom of the page; both fields keep the text; Save is still enabled | `job-details-form.tsx`, `catch` in `onSubmit` |
| Create a Job | New job, with a title and a description longer than the screen. Repeat at 375 x 667 | In the dialog: "This may have worked. Reload the page and check before you try again."; the message is on screen, both fields keep the text | `new-job-dialog.tsx`, `catch` in `onSubmit` and the `max-h-[25svh]` on the description |
| Add a Member | Add member, type an email, pick a role | In the dialog: "We couldn't add the member. Check your connection and try again."; email and role stay | `add-member-dialog.tsx`, `catch` in `onSubmit` |
| Add a company, step 1 | Add company, type a name, Continue | In the card: "This may have worked. Reload the page and check before you try again."; the name stays | `add-company-wizard.tsx`, `catch` in `NameStep` |
| Add a company, step 2 | With the connection on, finish step 1. Then break it, pick a color, Finish | In the card: "We couldn't save your branding. Check your connection and try again."; the color stays | `add-company-wizard.tsx`, `catch` in `BrandingStep` |

**Round 3, ended session** (API running, online). Load the page, delete the API's session cookie in DevTools (Application, Cookies), then do each action above. Expect the sign-in page, with no connection message on the way. Proves `unstable_rethrow(error)` as the first line of each `catch`.

**Round 4, redirects that mean success** (API running, online). Expect no error toast or message, not even for a moment:

- Sign out: lands on sign-in (`nav-user.tsx`).
- As a second Member, leave the company: lands on another company or onboarding (`member-actions.tsx`, `onRemove`).
- Create a company in the wizard: goes to step 2, then to its dashboard. It does not redirect. The create that does redirect is on onboarding, ticket 02.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All rounds pass for the eight actions, with each message seen on the screen and not only in the page. At 375 wide the sign-out toast is above the sidebar sheet. The review fixes pass too: a 504 on "New job" shows the A-38 message with the title kept, and the Job is in the list once after a reload; an ended session leads to sign-in with no message from the board, the sheet, the Branding card and Company settings, and nothing is saved.

Seen, not changed: on the overview, the Branding card's error is at the top of the card, so it can be off the screen when "Save branding" is pressed at the bottom (ledger A-64).

### Review fix: a create answered with a 5xx

`createJob` (`apps/web/app/actions/jobs.ts`) and `postCompany` (`apps/web/app/actions/companies.ts`) said "Something went wrong. Please try again." for a 5xx, although a gateway's timeout can hide a create that worked. They now return the A-38 message. Not seen in a browser yet.

Steps, API and web app running. In `create` of `apps/api/src/jobs/jobs.controller.ts`, and of `apps/api/src/companies/companies.controller.ts`, temporarily make the method `async` and replace its `return` with these two lines (keep the call that was there). Take them out afterwards:

```ts
await this.jobs.create(user, membership, dto); // companies: this.companiesService.create(userId, createCompanyDto)
throw new GatewayTimeoutException(); // from '@nestjs/common'
```

| Do | Expect | Proves |
|---|---|---|
| New job, type a title, Create | In the dialog: "This may have worked. Reload the page and check before you try again."; the title stays. After a reload the Job is in the list, once | the `status >= 500` branch in `createJob` |
| Add company, type a name, Continue | The same message in the card; after a reload the company is in the switcher | the `status >= 500` branch in `postCompany` |
| `/onboarding` as a User with no company, Create company | The same message in the form; after a reload the dashboard opens | the same branch, through `createCompany` |

### Review fix: one helper for "Check your connection and try again."

`callFailedMessage(error)` in `apps/web/lib/action-failure.ts` throws Next.js's own signals on and returns that sentence. The Job, Member and overview actions and the form builder use it in place of `unstable_rethrow(error)` plus the text. No text changed, so there are no new steps: rounds 1 to 4 above (and ticket 04) prove it. Where they name `unstable_rethrow(error)` in one of those files, read `callFailedMessage(error)`.

### Review fix: an ended session no longer shows "Check your connection" first

Moving a candidate (on the board and in the sheet), the Branding card and Company settings caught the redirect to sign-in as a failed call. They now throw Next.js's own signals on first. The texts are the same. Not seen in a browser yet.

On the board the card goes back to its column when the signal is thrown on: React ends the transition for a rejected action as for a finished one (`entangleAsyncAction` in `apps/web/node_modules/next/dist/compiled/react-dom/cjs/react-dom-client.development.js`), and `useOptimistic` then shows the server's columns.

Steps, API and web app running. For each row: load the page, delete the API's session cookie in DevTools (Application, Cookies), do the action. Expect the sign-in page, with no connection message on the way.

| Do | Also expect | Proves |
|---|---|---|
| Candidates, board view: drag a card to another column | After signing in again, the card is in its old column | the `catch` in `move`, `candidates/pipeline-board.tsx` |
| The same with "Move to stage" on a card | The same | the same |
| Candidate sheet: choose another stage | The same, in the sheet | the `catch` in `move`, `candidates/candidate-move.tsx` |
| Company overview of a company with no color: "Brand it", pick a color, save | No color saved | the `catch` in `onSubmit`, `branding-card.tsx` |
| Company settings: change the name, save | The old name | the `catch` in `onSubmit`, `company-settings-form.tsx` |

Then repeat the five with the session in place and the API stopped. Expect the messages of before: a toast "Couldn't move the candidate" with "Check your connection and try again." and the card or the stage back where it was; "We couldn't save your branding. Check your connection and try again."; "We couldn't save your settings. Check your connection and try again."
