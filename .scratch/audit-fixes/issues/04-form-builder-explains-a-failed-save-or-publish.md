# 04: The form builder explains a failed save or publish

**What to build:** When saving or publishing a form fails, the recruiter's questions stay on screen and a message says why. A refused publish shows a toast with the text of the API's error list, which names the Screening rule or question. Findings A-26 and A-27 (form builder). Spec stories 12, 17, 20.

The save inside Publish rebuilds the builder, so an error held by the builder is lost. The toast lives outside it and survives. Errors are still put on the questions when the builder is still there.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Every refused or failed publish shows a toast with its reason
- [x] Removing a question that a Screening rule uses, then publishing without saving first, shows a toast that names the rule
- [x] Errors still appear on the questions when the builder was not rebuilt
- [x] A save or publish whose call fails keeps the questions, and saving again works
- [x] Framework signals are rethrown first; a session that has ended leads to sign-in
- [x] A Job whose form was never published can still publish its default form
- [x] Browser check of the cases above, with the API stopped and with the browser offline; results recorded below

## Comments

Built. Type check, lint, shared tests and API tests pass. **Nothing below has been seen in a browser yet**, so every box is still open.

Found on the way: after a refused publish the questions are saved but the copy kept in the browser is not cleared. The rebuilt builder compared the two as text, and Postgres gives a question's keys back in another order, so a form with a question added since the last save would open locked behind "You have unsaved changes". The comparison is now `sameFormFields` in `packages/shared/src/form-fields.ts`, with tests.

### Steps for the browser check

Sign in as an owner or recruiter. All code is in `apps/web/components/dashboard/jobs/form-builder/form-builder.tsx` unless another file is named. Look at the screen, not only the DOM.

**Setup.** Job A: publish a form with two choice questions, "Work permit" and "Notice period", then on Settings add a Screening rule on each. Job B: a new Job whose form was never published.

| # | Do | Expect | Proves |
|---|---|---|---|
| 1 | Job A: delete "Work permit", add a short text question with a text, wait a second, Publish without saving, confirm | The dialog closes; toast "Couldn’t publish the form" with "... screening rule about “Work permit” needs this question ..."; the page says "Draft has unpublished changes"; both edits are still there; **no** "You have unsaved changes" banner, and the questions can be edited | `toast.add` with `PUBLISH_TOAST_ID` in `publish()`; `sameFormFields` in `backupDiffers` |
| 2 | Leave the toast alone for 10 seconds, then open Settings | The toast is still there, on Settings too | `timeout: 0` |
| 3 | Back on the form, press Publish again without an edit | One toast, not two, still naming the rule; the builder is not rebuilt | the shared `id` |
| 4 | Also delete "Notice period" and Publish | The toast names both rules, and all of its text is readable. Repeat at 375 x 667 | `fieldErrors.map(...).join(" ")` |
| 5 | Remove both rules on Settings, go back, Publish | "Form published" takes the place of the error and leaves after about 5 seconds | `timeout: 5000` on the success toast |
| 6 | Stop the API (not Docker). Edit a question, Save draft | Toast "Couldn’t save the draft", "Check your connection and try again."; the page and the edit stay; the spinner stops | `catch` in `save` |
| 7 | API still stopped: Publish, confirm | The dialog closes; toast "Couldn’t publish the form", "Check your connection and try again."; the edit stays | `catch` in `publish()` |
| 8 | Start the API, do not reload, Save draft, then Publish | Both work | the builder kept its state |
| 9 | Repeat 6 to 8 with the API running and the browser offline (DevTools, Network, Offline) | The same | the same two `catch` blocks |
| 10 | Edit a question, delete the session cookie in DevTools (Application, Cookies), Save draft. Sign in again and repeat with Publish | The sign-in page both times, with no connection message on the way | `unstable_rethrow(error)` first in each `catch` |
| 11 | Job B: Publish without any edit | "Form published", "Published version 1" | `canPublish` and the `!status.hasDraft` content, both unchanged |
| 12 | Another new Job: stop the API, Publish without an edit, start the API, Publish again | The connection toast first, then "Form published" | the same, after a failed call |

**Errors on the questions.** The browser checks a form with the API's own rules before it sends anything, so the API never refuses a question from the normal page. To see it, temporarily add this as the first line of `saveDraft` in `apps/api/src/forms/forms.service.ts`, and take it out afterwards:

```ts
throw new BadRequestException({ message: 'Test', errors: [{ path: '0.label', message: 'Test error' }] });
```

Edit a question and Save draft: the first question's card opens with "Test error" under its text, and "Test" shows under the buttons. Then Publish: the same card error, plus the toast with "Test error". The builder was not rebuilt in either case. Proves `applyErrors` in `save` and `publish()`.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All steps pass, including both API answers with errors on a question and the review fix (API stopped in the middle of a publish, and a publish that worked but whose reply was lost: pressing Publish again made no second version). When a publish works, the error toast fades out within about a tenth of a second of the success toast appearing. Two rules in one toast are readable at 375 wide.

### Review fix: Publish with unsaved edits, when the publish gets no reply

The save inside Publish called `revalidatePath`, so Next.js rendered the page again even when the publish after it got no reply; with the API down that ended on the error page. `publishForm` (`apps/web/app/actions/forms.ts`) now refreshes the dashboard only when the publish got a reply, and something was saved or published.

What the builder shows after a lost reply: the questions stay. Without a refresh it would still say "Unsaved changes", which is wrong (they were saved) and makes "Reload the page" look risky. So the action returns `saved: true` and the builder says "Draft has unpublished changes", as it already did for a lost reply without edits. Pressing Publish again without a reload sends only the publish: if the first one had worked, the API answers "There is no draft to publish." instead of making a second version.

Not seen in a browser yet. Steps, on a Job with a published form. To lose the reply, temporarily add this as the first line of `publish` in `apps/api/src/forms/forms.service.ts` (the API stops itself), and start the API again after each row; `pnpm dev` starts it by itself after a file change only:

```ts
process.exit(1);
```

| Do | Expect | Proves |
|---|---|---|
| Edit a question, Publish without saving, confirm | The builder stays, with the edit; toast "Couldn’t publish the form", "This may have worked. Reload the page and check before you try again."; the label says "Draft has unpublished changes"; no error page | no `revalidatePath` before `if (!response)` in `publishForm`; `result.saved` in `publish()` |
| Start the API again, reload | The edit is there, "Draft has unpublished changes", no "You have unsaved changes" banner | the save in `putDraft`, `clear()` |
| The same edit and publish, then start the API with the line removed and press Publish without reloading | "Form published"; the version goes up by one | `hasDraft` in `publish()` |
| Put the line after `const published = await this.forms.publish(...)` instead. Edit, Publish, start the API, Publish again without reloading | Toast "There is no draft to publish."; after a reload, one new version | the same |
| Line removed: edit, Save draft | "Draft saved"; the label says "Draft has unpublished changes" | `saveFormDraft` still refreshes |
| Rows 1 and 5 of the table above (a refused publish, then one that works) | As written there | `content \|\| response.ok` in `publishForm` |
