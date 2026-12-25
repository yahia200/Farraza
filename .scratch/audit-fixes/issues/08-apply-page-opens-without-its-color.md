# 08: The apply page opens without its color

**What to build:** When only the company's branding fails to load, public pages open without the color, so Applicants can still apply. Finding A-42. Spec story 30.

The catch goes **around** the cached read, not inside it, or "no color" would be cached for an hour. Framework signals are rethrown first.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] With only the branding request failing, the company page and the apply page open without the color
- [ ] The failure is logged
- [ ] Once branding works again, the color is back on the next load, not an hour later
- [ ] An unknown company still ends in "not found"
- [ ] Browser check with only the branding request failing; results recorded below
