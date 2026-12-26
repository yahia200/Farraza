# 10: Public pages are current, and an old screen can't undo work

**What to build:** Browser tests with two people, and tests of the cached public pages in the production build. Stories 10, 15.

**Public pages**

- Closing a Job takes it off the Company page and its apply page. Reopening brings both back.
- A new Job title, Company name, color or logo shows at once.
- A saved draft stays hidden; publishing shows it.
- One Company's sign-in and saves leave another Company's public pages cached: no new API request, counted by the proxy.

**Two people**

- One rejects while the other has the old board open. The second person's Move is refused with "Someone else just moved this candidate", and the card then shows in Rejected. The same from the Candidate's sheet.
- Dragging a card to another Stage moves it, and it is still there after a reload. The only drag test; the others use the menu.
- Two people change different fields of one Job, then of the Company. Both changes are kept.
- Setting the color from the overview leaves the name alone, and saving Company settings leaves an uploaded logo alone.
- An interviewer sees no control they can't use: no Move, no Job editing, no Member actions.

**Blocked by:** 09 (the proxy counts requests)

**Status:** ready-for-agent

- [x] Every point above
- [x] The cache test proves the page was cached first: a second load makes no API request
- [x] Each cache test uses its own Company, because the cache lives as long as the server
- [x] Seen failing for the right reason: one public refresh removed, and `fromStageId` left out

## Comments

**Built on 26 December 2026**, 13 tests: `apps/e2e/tests/public-pages.spec.ts` (`@public-pages`, 5), `stale-screens.spec.ts` (`@stale-screens`, 7) and `interviewer.spec.ts` (`@roles`, 1).

**The cache in these tests is the web server's.** Every cache test opens the Company page and the apply page twice and counts: 3 API requests, then none. The browser's own cache can't be the reason: the fixture answers logos with `context.route`, and Playwright then turns that cache off (`Network.setCacheDisabled` in `playwright-core/lib/coreBundle.js`, `_updateProtocolRequestInterceptionForSession`). The draft test is the one without this step, on purpose: its first visit comes after the draft was saved, or an older copy could hide a leak.

**Dragging.** `locator.dragTo()` works with pragmatic-drag-and-drop as it is, without extra mouse steps. With the board's drop handler taken out, the test fails.

**Old screens.** Where the point is about an old screen, the test first checks that the screen is still old. "Leaves the name alone" and "leaves an uploaded logo alone" are tested with a change that the open screen doesn't know of; the logo also with one it does know of.

**The interviewer** may leave the Company, so their own row has a menu with only "Leave". For every other control the test first sees it as the owner, so a renamed control can't pass as a missing one.

**What was broken to see each test fail** (each restored afterwards)

| Broken | Seen |
|---|---|
| Closing doesn't refresh the list of open Jobs | The Job is still on the Company page |
| Closing doesn't refresh the Job's own page | The apply page is still open |
| Saving a Job doesn't refresh its page, then doesn't refresh the list | Old title on the apply page, then on the Company page |
| Saving Company settings doesn't refresh the public pages | Old name |
| Uploading a logo doesn't | The name and color steps pass, the logo is missing |
| Publishing doesn't refresh | The new question isn't in the page |
| The API gives Applicants the newest form version, draft or not | The draft's question is asked |
| All Companies share one cache tag | The other Company's pages are read again |
| `fromStageId` left out, on the board and in the sheet | Each test: no "Someone else just moved this candidate" |
| The board ignores drops | Drag: no "Moved Mona Ali to Interview." |
| Job details sends every field | The other person's title is gone |
| Company settings sends every field | The other person's name is gone, and so is the uploaded logo |
| The overview's color form sends the name too | The new name is gone |
| Everyone may Move; everyone sees "Add member" | Interviewer: the control is there |

**Time:** the 13 tests take 24 s; 10 times each, 130 passed in 2.8 min.
