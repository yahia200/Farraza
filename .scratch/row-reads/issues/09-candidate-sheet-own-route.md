# 09: Candidate sheet as its own route

**What to build:** Opening or closing a candidate no longer reloads the board or table behind the sheet. A candidate still has a URL that loads directly, the Table/Board choice survives, and marking seen, rating, moving and notes work as before. See report B2; it was not tried, so read the installed Next routing docs first.

**Blocked by:** 02, 08

**Status:** ready-for-agent

- [ ] Opening a candidate requests only what the sheet shows
- [ ] Direct load, refresh, back and forward work on a candidate's URL
- [ ] Every link to a candidate (card, table row, overview lists) points at the new URL
- [ ] A rating, move or note still updates the card behind the sheet
- [ ] `.claude/rules/web.md` updated
