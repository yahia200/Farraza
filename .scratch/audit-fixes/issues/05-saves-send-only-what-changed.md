# 05: Saves send only what changed

**What to build:** Saving a Job's details or a company's settings and branding sends only the fields the person changed, so a colleague's change to another field survives. Clearing a Job's description still removes it. Finding A-24. Spec stories 4 to 8.

- Which fields to send is a pure function in the shared package, beside the existing logo-save plan.
- A missing description means "leave it"; an empty one means "remove it". **Change the form and the action together:** today the action turns a missing description into an empty one, so changing only the form would wipe descriptions.
- Saving branding no longer needs a name. This covers all three callers: company settings, the overview's branding card and the add-company wizard.
- When only a logo file changed, only the upload is sent.
- Two people changing the same field still ends with the last save.

**Blocked by:** 03 (same files: the Job details form and the add-company wizard)

**Status:** ready-for-agent

- [ ] Shared tests: one field changed, several, none, a cleared description, a value typed and then restored
- [ ] Fixing a Job's title leaves the description alone; clearing the description removes it
- [ ] Renaming the company leaves its color and logo alone; setting the color from the overview leaves the name alone
- [ ] The wizard's branding step saves only what was filled in
- [ ] A save with only a new logo file sends the upload and nothing else
- [ ] Browser check: two tabs, a different field changed in each; and set a color on the overview, go back to Settings, rename. Results recorded below
