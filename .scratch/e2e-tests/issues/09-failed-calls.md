# 09: A failed call says so and keeps your text

**What to build:** The fault proxy, and browser tests that use it. This turns the hand checks of audit-fixes tickets 01 to 06 and 08 into tests that can be repeated. Story 14. Spec: "Fault proxy".

- **Proxy rules:** refuse, delay, answer 5xx, do the work and drop the reply. Each rule belongs to one visitor or one Company. It also counts requests.
- **A page that can't load** shows "Try again" with the sidebar still there, and works once the API is back.
- **A failed save** keeps what was typed: Job details, a draft form, Company settings, a note, a Member's role.
- **Sign-in, sign-up, forgot and reset password** say that the call failed.
- **Creating a Company or a Job with a lost reply** says "This may have worked. Reload the page and check before you try again."
- **Closing a Job with a lost reply** still takes its public page down.
- **Publishing with a lost reply** shows its message, and the new form is public.
- **A failed color request** still opens the apply page.
- **Two quick Moves of one card** with every call delayed: both succeed.
- **Request counts:** opening a Candidate from the list costs two API requests, and coming back to the overview costs two.

The exact messages and expected results are under "Results" in `.scratch/audit-fixes/issues/`.

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [x] Every point above
- [x] A rule in one test doesn't affect another running at the same time, shown by a test
- [x] With no rules, the main journey behaves the same through the proxy: uploads, logos, cookies and redirects included
- [x] Each test checks that its rule was really used, so a rule that matches nothing can't pass
- [x] Seen failing for the right reason: record what was broken

## Comments

**Built on 26 December 2026.** The proxy is `apps/e2e/setup/fault-proxy.ts`, the helper `apps/e2e/support/faults.ts` (12 unit tests in `faults.test.ts`), and the browser tests `apps/e2e/tests/failed-calls.spec.ts` (tag `@failed-calls`, 19 tests).

**How a test uses it.** The `faults` fixture of `support/browser.ts` has `refuse`, `delay`, `answer` and `dropReply`, and `watch`, which only lists the calls. Each takes a visitor's address or a Company's slug, and optionally a method and a path. The fixture removes the rules when the test ends, and fails the test when no call matched one of its faults.

**One request to the API.** With the reply dropped, the API got each call once: 20 of 20 in the unit test while 100 calls of another visitor went on undisturbed, and in the browser for creating a Company and creating a Job. Neither Next.js nor its `fetch` sent one again.

**What was broken to see each test fail** (each restored afterwards)

| Broken | Seen |
|---|---|
| `app/(dashboard)/error.tsx` removed | Page that can't load: the message is there, the sidebar isn't |
| The form is reset in the `catch` of Job details, the draft form, Company settings, sign-up and reset password | Each test: the typed text is gone |
| The note's text isn't put back | Note: the box is empty |
| The role change throws its error on | Role: no "Couldn't change the role" toast |
| No message in the `catch` of sign-in and forgot password | Each test: its message is missing |
| Onboarding shows another text | Creating a Company: "This may have worked. ..." is missing |
| `createJob` sends the call again after a lost reply | Creating a Job: two `POST .../jobs` instead of one |
| Public pages refreshed only when there was a reply (close, publish) | The public page stays open; the public form stays the old one |
| `getBrandingOrNull` throws its error on | Both color tests: the apply page doesn't open |
| The board sends the server's Stage as `fromStageId` | Two quick Moves: "Couldn't move Mona Ali to Interview." |
| The Candidate page reads the Members too | Opening a Candidate: a third call, `GET .../members` |
| `router.refresh()` on coming back | Overview: a third call, `GET /users/me` |
| The proxy ignores which visitor a rule is for | Separate rules: the other visitor's sign-up fails too |
| A rule with a path that matches nothing | "No call matched this rule: refuse any call /\/forms$/ of visitor ..." |

**Found on the way, in the setup.** `next start` keeps rendered pages in `.next/server/route-cache`. A build from Turborepo's cache leaves that folder alone, so a run after restoring broken code still showed the broken page. `run.ts` now empties the folder before every run.

**Not covered here:** a browser that is offline (audit-fixes tickets 01 to 04 checked it by hand), a 5xx or a lost reply for the failed saves (they are tested with a refused call only), and Google sign-in.

**Time:** the 19 tests take 18 s; 10 times each, 190 passed in 2.0 min. The whole suite with the proxy in between: 66 passed in 37 s.
