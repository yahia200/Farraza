# 02: Clear new applications

**What to build:** A Member's new list empties as they work: opening an Application removes it, and "mark all as seen" removes everything. See the spec: "New applications" and "Marking as seen".

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] Once the candidate sheet is on screen, the browser tells the API the Application was seen, from wherever the sheet was opened. Every role may.
- [ ] Loading the Application's data marks nothing.
- [ ] Back on the overview, the opened Application is gone and the next one has taken its place.
- [ ] It is per Member: a colleague's list is unchanged.
- [ ] Opening the same Application again is harmless.
- [ ] An Application of another company, or of another Job than the one addressed, is refused as not found.
- [ ] "Mark all as seen" moves `applications_seen_before` to now: the list and its count are empty, and Applications submitted afterwards appear.
- [ ] Service specs cover marking one, marking all and the refusals.
