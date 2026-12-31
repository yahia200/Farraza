# 04: See the web address before creating a Company

**What to build:** A User types the name, sees the exact web address their Company will get, and then confirms or goes back. A typo no longer costs them their only Company. Spec: "The web address before confirming", stories 5 and 6.

**Blocked by:** 03 (it changes the same two screens)

**Status:** ready-for-agent

- [ ] Onboarding and "Add company" share one step: the name, then the address with "Create company" and a way back that keeps the name
- [ ] A signed-in read turns a name into a free address with today's rules. It reserves nothing
- [ ] Creating a Company accepts that address as an optional value, checked for its format and against the reserved names. Without it, the API picks one as today
- [ ] If the address was taken in between, the API answers 409 with a code of its own, and the form shows a new address to confirm
- [ ] The address created is always the one shown. People can't type their own
- [ ] The step makes one request when the name is confirmed, not one for every key
- [ ] Focus moves to the new part of the step, and a screen reader hears the address
- [ ] After a lost reply the form says that it may have worked, as today
- [ ] Unit tests for the check of an address. Service specs for a taken and a reserved one, and for no address
- [ ] End-to-end tests written: the address shown is the address created, on both screens. New routes are in the lists for roles, separation and valid bodies
- [ ] Checked in the browser pane at phone and desktop width, with a taken name and a reserved one
- [ ] `pnpm check` passes
