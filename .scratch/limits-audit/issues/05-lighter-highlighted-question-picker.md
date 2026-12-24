# 05: Lighter Highlighted question picker

**What to build:** The picker's choices arrive with the pipeline board, so the candidates page no longer reads the form, and ticks are saved once when the picker closes. Spec stories 22-25.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The candidates page makes one API request fewer for Members who can manage Jobs
- [ ] The choices come from the latest published form, never the draft
- [ ] Interviewers receive no choices and see no picker
- [ ] Ticking several Questions then closing sends one save; closing with no change sends none
- [ ] A failed save restores the previous ticks and shows a message
- [ ] Board tests cover the choices by role
