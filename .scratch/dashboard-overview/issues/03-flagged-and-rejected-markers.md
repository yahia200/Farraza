# 03: Flagged and rejected markers

**What to build:** A Member sees which new Applications a Screening rule flagged or rejected, and why, so a wrong rule gets noticed. See the spec: "New applications".

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] A flagged row is marked **Flagged**, with the rule's reason in a tooltip.
- [ ] Unseen auto-rejected Applications join the list, marked **Rejected**, with the reason in a tooltip.
- [ ] One that is both is marked **Rejected** only.
- [ ] Interviewers see no auto-rejected Applications, in the rows or in the count.
- [ ] Applications a colleague rejected by hand are left out, as are hired ones.
- [ ] An auto-rejected Application that a colleague moves back before the Member opens it stays without the **Rejected** marker. If a colleague then rejects it by hand, it leaves the list.
- [ ] An ordinary new Application has no marker.
- [ ] Service specs cover each case above.
