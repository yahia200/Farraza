# 05: Saves send only what changed

**What to build:** Saving a Job's details or a company's settings and branding sends only the fields the person changed, so a colleague's change to another field survives. Clearing a Job's description still removes it. Finding A-24. Spec stories 4 to 8.

- Which fields to send is a pure function in the shared package, beside the existing logo-save plan.
- A missing description means "leave it"; an empty one means "remove it". **Change the form and the action together:** today the action turns a missing description into an empty one, so changing only the form would wipe descriptions.
- Saving branding no longer needs a name. This covers all three callers: company settings, the overview's branding card and the add-company wizard.
- When only a logo file changed, only the upload is sent.
- Two people changing the same field still ends with the last save.

**Blocked by:** 03 (same files: the Job details form and the add-company wizard)

**Status:** resolved

- [x] Shared tests: one field changed, several, none, a cleared description, a value typed and then restored
- [x] Fixing a Job's title leaves the description alone; clearing the description removes it
- [x] Renaming the company leaves its color and logo alone; setting the color from the overview leaves the name alone
- [x] The wizard's branding step saves only what was filled in
- [x] A save with only a new logo file sends the upload and nothing else
- [x] Browser check: two tabs, a different field changed in each; and set a color on the overview, go back to Settings, rename. Results recorded below

## Comments

Built. Shared tests (6 new, `changed-fields.test.ts`), API tests, type checks and lint pass. The first box is proved by those tests; the forms and actions have no automated test (the spec allows none in the web app), and **nothing below has been seen in a browser yet**, so the other boxes are open.

### Steps for the browser check

Sign in as an owner of a company with a name, a color, an uploaded logo and a Job with a title and a description. "Two tabs" means both tabs are loaded **before** either saves. After each save, reload the page and read the values there: the form that saved keeps showing what it loaded, so it can still show the old value of a field it did not send. In DevTools, Network, the body of the Server Action's `POST` shows which fields were sent.

| # | Do | Expect | Proves |
|---|---|---|---|
| 1 | Job Overview in two tabs. Tab A: rewrite the description, Save. Tab B: change the title, Save. Reload | The new title **and** A's description. B's request has a `title` and no `description` | `job-details-form.tsx`, `changedFields` in `onSubmit`; `updateJob` in `app/actions/jobs.ts`, the `description === undefined` line |
| 2 | Clear the description, Save. Reload, and open the public Job page | The description is gone from both | the same line in `updateJob`: an empty text becomes `null` |
| 3 | In one tab: change the title, Save, then change it back to the first title, Save. Reload | The first title | `form.reset(values)` in `job-details-form.tsx`: the last save is what the next one is compared with |
| 4 | Type in the title, then restore it | Save is disabled, nothing is sent | `isDirty` on the button |
| 5 | Settings in two tabs. Tab A: change the color, Save. Tab B: rename the company, Save. Reload | The new name, A's color, and the uploaded logo is still there. B's request has only `name` | `logo-form.ts`, `changedFields` and `changes` in `saveCompanyBranding` |
| 6 | As 5, but tab A uploads a new logo | The new name and A's logo | `planLogoSave` in `logo-form.ts` |
| 7 | Remove the color in Settings, Save, reload. Stay in one tab: open Settings, use the sidebar to go to the overview, "Brand it", pick a color, Save. Go back to Settings with the sidebar, rename, Save. Reload | The new name and the color. The request has only `name` | `saveCompanyBranding`: the form Next.js kept mounted is compared with its own loaded values |
| 8 | Remove the color again. Overview in tab A with "Brand it" open; Settings in tab B: rename, Save. Tab A: pick a color, Save. Reload | B's name and A's color. A's request has only `brandColor` | `branding-card.tsx`, which passes no name |
| 9 | Settings: pick only a new logo file, Save | One request, the upload (`FormData`), and no settings request after it. Toast "Settings saved", the new logo shows | the `Object.keys(changes).length === 0` line in `logo-form.ts` |
| 10 | Remove the color in Settings, Save. Reload | No color | `brandColor \|\| null` in `logo-form.ts` |
| 11 | Add company, step 2, three times: only a color; only a logo file; only a logo link. Finish | It lands on the new dashboard each time. Requests: only `brandColor`; only the upload; only `logoUrl` | `add-company-wizard.tsx`, `BrandingStep` |

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All 11 steps pass. The API received only what changed, for example `{"title":"Second title"}`, `{"name":"Renamed Co"}`, `{"brandColor":"#554433"}`, `{"description":null}`, and only the upload for a new logo.
