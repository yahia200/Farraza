# 05: Recent and quiet jobs

**What to build:** A Member jumps to the Jobs that are moving, and a Member who manages Jobs also sees which ones have gone **Quiet**. See the spec: "Recent jobs", "Role-specific" and "Layout".

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] **Recent jobs**, for every role: 3 open Jobs, ordered by the later of the date opened and the last Application.
- [ ] Each shows its title (opening that Job's candidates), when the last Application arrived or "Opened <date>" if there are none, and copy apply link. "Show all" opens the Jobs page.
- [ ] **Quiet jobs**, for Members who manage Jobs: open for at least 14 days with no Application in that time. A reopened Job counts from when it was reopened.
- [ ] Each shows its title and copy apply link. 5 and the total count, longest quiet first, "Show all" opens the Jobs page.
- [ ] A Job actually showing under Quiet jobs is left out of Recent jobs. Interviewers have no quiet list, so their recent jobs include quiet ones.
- [ ] Draft and closed Jobs show in neither.
- [ ] A section with nothing to show is hidden.
- [ ] Publishing, closing or reopening a Job shows on return to the overview.
- [ ] The loading skeleton includes the new sections.
- [ ] Service specs cover the ordering, the 14 day boundary and the roles.
