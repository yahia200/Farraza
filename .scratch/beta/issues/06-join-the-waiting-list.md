# 06: Join the waiting list

**What to build:** A User who finds the Beta full joins the Waiting list with one click, and sees that they are on it whenever they come back. Spec: "Waiting list", stories 14, 16 and 19.

**Blocked by:** 05

**Status:** resolved

- [x] A new table holds the User, when they joined, when they were let in and when that email was sent. A User is on it at most once, and the row goes when the User is deleted. The change only adds, and the database docs describe it
- [x] Joining needs a session and a verified email. It is refused for an Owner and while the Beta still has places
- [x] Joining twice, also at the same moment, answers the same as once and keeps the first date
- [x] The read of ticket 03 also says whether the caller is on the list
- [x] The full screen shows "Join the waiting list". Afterwards, and at every later visit, it shows "You're on the waiting list. We'll email you when it's your turn."
- [x] After a lost reply, trying again does no harm and ends in the same screen
- [x] A User on the list can still be added to a Company as a Member
- [x] Service specs: who may join, and joining twice
- [x] End-to-end tests on the second API written: joining, joining twice at once, refused when unverified. The new route is in the lists for roles, separation and valid bodies
- [ ] Every row of the spec's table of situations, except "Let in", was checked by hand at phone and desktop width
- [x] `pnpm check` passes

## Comments

Built on 2026-12-31. The open box needs the browser check on `feat/beta`, with the local API started with `MAX_COMPANIES=0` and the new table in its database. The end-to-end tests are written and **not run** (ticket 10).

- **The route** is `POST /api/waiting-list`, without a body. It answers 200 `{ joinedAt }` every time, so the first date shows in the answer. An Owner and an unverified email get the refusals of ticket 03, and a User who may create a Company gets a 409 with `beta_has_places` (`BETA_HAS_PLACES` in `packages/shared/src/company-creation.ts`).
- **The read** answers `{ refusal, onWaitingList }`. `onWaitingList` is true for whoever has a row, also once they are let in or own a Company. The screens look at it only beside `beta_full`.
- **The table** `waiting_list` (model `WaitingListEntry`) has the User as its key instead of an id of its own, like `mfa_totp`. No index for "oldest first": the list is short.
- **For ticket 07:** the refusal is now decided in `CompaniesService.creationRefusal`, so a reserved place goes there, before `beta_full`. Someone let in then gets `beta_has_places` if they join again, whose text ("You can create your company now") fits them too. `CompaniesService` already has the `WaitingListRepository`. Specs can use `testing/in-memory-waiting-list.repository.ts`, which keeps only the date of joining so far. `docs/db-schema/accounts.md` §3.29 says that nothing uses `let_in_at` and `email_sent_at` yet: change that.
- **The screen for people on the list** leaves out the contact address, as in the spec's table.
- **After a failed call** the button stays, with "Check your connection and try again." beside it. The web app can't be tested on this end to end, because it talks to the API that is never full: look at it by hand.
- **Checked on scratch Postgres databases,** one built from empty and one upgraded from the contract of `feat/beta` with a User in it. The upgrade plan had two steps, both adding: the table and its foreign key. On each, 200 races of five joins at once gave one row and one date every time, a join that started while another was uncommitted waited and got its date, and deleting the User deleted the row.
- **The development database** needs `pnpm --filter api exec prisma db update`. That also writes a new folder in `apps/api/migrations/snapshots/` and changes `migrations/app/refs/db.json`: commit both, as earlier schema changes did.
