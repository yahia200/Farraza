# 04: Show New applications totals above 99 as "99+"

**What to build:** A Member with a large backlog sees "99+" and the count stops reading after 100. Totals up to 99 are exact. Only New applications is capped. See report C1.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] The API reads at most 100 rows to answer the total, and the response makes "more than 99" unambiguous in the shared types
- [ ] Every place the web shows this total shows "99+" above 99, and "Show all" still appears when there are more than are listed
- [ ] Specs cover 99, 100 and more
