# 08: Fewer reads on the company overview

**What to build:** The overview shows the same lists and totals from fewer database reads: a total is asked for only when its list is full, whether any Job exists only when none is open, and open Jobs are read once. Spec story 27.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] What the overview shows is unchanged for every role
- [ ] No count is read for a list that is not full; a full list still shows its real total
- [ ] Open Jobs are read once
- [ ] Overview tests cover empty, part-full and full lists
