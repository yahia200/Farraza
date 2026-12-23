# 04: "Show all" new applications

**What to build:** A Member with more than 5 new Applications follows "Show all" to a page listing every one of them across Jobs. See the spec: "The 'show all' page".

**Blocked by:** 02, 03.

**Status:** ready-for-agent

- [ ] "Show all" on the new list opens `/dashboard/[companySlug]/new-applications`.
- [ ] Same rows, markers and rules as the overview, including what an Interviewer does not see.
- [ ] 25 at a time with "Load more". No filters or sorting.
- [ ] "Load more" continues from the last row shown, by submitted time and id. Opening some Applications and then loading more skips none and repeats none, including Applications submitted at the same instant.
- [ ] The page has its own "mark all as seen" button and says when there is nothing new.
- [ ] An opened Application is gone on return.
- [ ] The loading skeleton has the shape of the page.
- [ ] Service specs cover paging.
