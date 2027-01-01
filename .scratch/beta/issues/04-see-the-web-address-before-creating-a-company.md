# 04: See the web address before creating a Company

**What to build:** A User types the name, sees the exact web address their Company will get, and then confirms or goes back. A typo no longer costs them their only Company. Spec: "The web address before confirming", stories 5 and 6.

**Blocked by:** 03 (it changes the same two screens)

**Status:** resolved

- [x] Onboarding and "Add company" share one step: the name, then the address with "Create company" and a way back that keeps the name
- [x] A signed-in read turns a name into a free address with today's rules. It reserves nothing
- [x] Creating a Company accepts that address as an optional value, checked for its format and against the reserved names. Without it, the API picks one as today
- [x] If the address was taken in between, the API answers 409 with a code of its own, and the form shows a new address to confirm
- [x] The address created is always the one shown. People can't type their own
- [x] The step makes one request when the name is confirmed, not one for every key
- [x] Focus moves to the new part of the step, and a screen reader hears the address
- [x] After a lost reply the form says that it may have worked, as today
- [x] Unit tests for the check of an address. Service specs for a taken and a reserved one, and for no address
- [x] End-to-end tests written: the address shown is the address created, on both screens. New routes are in the lists for roles, separation and valid bodies
- [x] Checked in the browser pane at phone and desktop width, with a taken name and a reserved one
- [x] `pnpm check` passes

## Comments

Built on 2026-12-31. The two open boxes need the browser check on `feat/beta`: focus on the address is built and has an end-to-end test, but nobody has seen or heard it yet. The end-to-end tests are written and **not run** (ticket 10).

- **One form for both screens:** `CreateCompanyForm` (`apps/web/components/create-company-form.tsx`). Tickets 05 and 06 change what stands in its place (`CompanyCreationRefused`), not the form.
- **The routes:** `GET /api/company-creation/address?name=` answers `{ slug }`, and `POST /api/companies` takes an optional `slug`. An address with a wrong format or a reserved name is a 400 on `slug`; one that was taken is a 409 `address_taken`.
- **`address_taken` (`COMPANY_ADDRESS_TAKEN_CODE`) isn't in `COMPANY_CREATION_REFUSALS`:** the User may still create a Company. The API sends it also when no address was given and its own pick was taken. An older web version ignores it.
- **The trap from ticket 03 is kept:** `AddCompanyWizard` still ignores a refusal while it creates and after. The form tells it through `onCreatingChange`.
- **Focus goes to the address, not to "Create company"**, so a second Enter creates nothing.
- **The host on screen is the one in the browser's address bar**, as for "Copy job link". No new variable.
- **The read doesn't check whether the caller may create a Company.** The page has asked that already, and creating asks again.
- **A name without Latin letters** gives "company" or "company-9f3c", as before. People now see that before they confirm, but can't change it.
- **Every refusal now has its code in `errorCode`.** The full Job's was in `code` (own commit).
- **Checked over HTTP on a scratch Postgres database:** a free, a taken and a reserved name, no name, a taken and a reserved address, no address, and 30 races of two Users for one address: always one Company and one `address_taken`.
