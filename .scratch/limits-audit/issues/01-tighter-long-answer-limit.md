# 01: Tighter long-answer limit

**What to build:** A new long-answer Question starts at 1,500 characters, and no one can set a limit above 5,000. Existing Questions keep their number. Spec stories 1-3.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A newly added long-answer Question shows 1,500 as its limit
- [ ] A limit of 5,000 saves; 5,001 is refused with a message naming the new range
- [ ] Published form versions and stored answers are untouched
- [ ] Shared package tests cover both sides of the maximum
- [ ] Database documentation states the new range
- [ ] Seed scripts still produce valid forms
