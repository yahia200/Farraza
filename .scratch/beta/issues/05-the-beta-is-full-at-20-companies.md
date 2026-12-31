# 05: The beta is full at 20 Companies

**What to build:** Once the set number of Companies exists, nobody new can create one. They see "The beta is full" and an address to write to. Joining an existing Company keeps working. Spec: "Limits as settings", "Creating a Company", stories 12, 13, 15 and 24.

**Blocked by:** 02 (the contact address), 04 (it changes the same two screens)

**Status:** ready-for-agent

Release this together with 06. Alone, a full Beta offers people only an email address.

- [ ] The number of Companies is a setting of the API: a whole number, 0 or more. In production the API refuses to start without it, with a message that names it. Elsewhere, leaving it out means no limit
- [ ] Every existing Company counts, and with the number at 0 nobody can create one
- [ ] The API refuses with a 409 and a code of its own, after the two checks of ticket 03. It counts no further than it has to
- [ ] Going over by one or two when several people create at the same moment is accepted, and a comment says so
- [ ] The read of ticket 03 also answers that the Beta is full, and both screens show it with the contact address before any form
- [ ] The end-to-end run starts a second API on the same test database with the number at 0. The main one gets a number that no run reaches. The second one is stopped at the end like the others, also after a failed run
- [ ] An end-to-end test on the second API: creating is refused, and being added as a Member works
- [ ] Service specs: at the limit, one below, 0, and no setting. Specs of the settings: missing in production, not a number, negative
- [ ] The environment docs, the deploy notes and the `e2e` skill mention the setting and the second API
- [ ] The full screen was checked by hand with the local API's number at 0
- [ ] `pnpm check` passes
