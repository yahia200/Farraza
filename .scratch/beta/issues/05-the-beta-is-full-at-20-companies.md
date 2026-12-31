# 05: The beta is full at 20 Companies

**What to build:** Once the set number of Companies exists, nobody new can create one. They see "The beta is full" and an address to write to. Joining an existing Company keeps working. Spec: "Limits as settings", "Creating a Company", stories 12, 13, 15 and 24.

**Blocked by:** 02 (the contact address), 04 (it changes the same two screens)

**Status:** resolved

Release this together with 06. Alone, a full Beta offers people only an email address.

- [x] The number of Companies is a setting of the API: a whole number, 0 or more. In production the API refuses to start without it, with a message that names it. Elsewhere, leaving it out means no limit
- [x] Every existing Company counts, and with the number at 0 nobody can create one
- [x] The API refuses with a 409 and a code of its own, after the two checks of ticket 03. It counts no further than it has to
- [x] Going over by one or two when several people create at the same moment is accepted, and a comment says so
- [x] The read of ticket 03 also answers that the Beta is full, and both screens show it with the contact address before any form
- [x] The end-to-end run starts a second API on the same test database with the number at 0. The main one gets a number that no run reaches. The second one is stopped at the end like the others, also after a failed run
- [x] An end-to-end test on the second API: creating is refused, and being added as a Member works
- [x] Service specs: at the limit, one below, 0, and no setting. Specs of the settings: missing in production, not a number, negative
- [x] The environment docs, the deploy notes and the `e2e` skill mention the setting and the second API
- [ ] The full screen was checked by hand with the local API's number at 0
- [x] `pnpm check` passes

## Comments

Built on 2026-12-31. The open box needs the browser check on `feat/beta`, with the local API started with `MAX_COMPANIES=0`. The end-to-end tests are written and **not run** (ticket 10).

- **The setting is `MAX_COMPANIES`.** An empty value is refused: read as a number it would be 0 and close the Beta. In production the API's commands need it too, because they check the same settings.
- **The refusal is `beta_full`,** the third check in `CompaniesService.creation`. For ticket 06: `isBetaFull()` there says whether the Beta has places. For ticket 07: a reserved place goes between that and the refusal.
- **What people see:** "The beta is full. We can't add new companies right now. Questions? Write to (the contact address)." Ticket 06 adds its button to that `case` in `CompanyCreationRefused`, which now gets the address as `contact`.
- **"Add company" in the company switcher stays enabled** for a Member while the Beta is full. Knowing it there would cost every dashboard page a request, which the spec rules out.
- **The second API** is `full-api` on port 3111, not 3104: another project's dev server was running there, and `pnpm e2e` stops when one of its ports is taken. `person.api.onFullBeta()` is the same person on it. The main API has `MAX_COMPANIES` 1000000.
- **For ticket 07's command:** `fullApiServer()` (`apps/e2e/setup/servers.ts`) has the folder (`cwd`, without an `.env`) and the settings (`env`) that the second API runs with, and `systemEnv()` has what a program needs from the computer: `spawn(process.execPath, [script, '1'], { cwd, env: { ...systemEnv(), ...env } })`. The settings alone are `fullApiEnv` in `settings.ts`.
- **Checked on a scratch Postgres database**, with both APIs started by `setup/serve.ts`: each answered on its port, creating was refused on the second one only, a Member was added there, and both stopped when the run's process was gone. With the number at 2 and one Company, the next User got in and the one after didn't. Without the setting the API didn't start and named it. Playwright itself has not started the second API yet.
