# 08: Lighter candidate sheet requests

**What to build:** Opening a candidate takes one detail request that includes the files, reads the Job's Requirements once, and marking it seen is one write instead of several reads and a write. See report Minor.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] The sheet makes no second request for files; an endpoint left without a caller is removed
- [ ] Requirements are not read twice for one detail request, and routes that don't use them no longer load them
- [ ] Marking seen keeps the same 404s and role rules, and stays idempotent
- [ ] Query counts before and after are reported
