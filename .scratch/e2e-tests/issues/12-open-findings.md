# 12: Open audit findings are recorded as tests

**What to build:** The helper `openFinding(id, { today, fixed })` and one test for each open finding below. Each shows today's wrong result and tells us when it is fixed. Story 5. Spec: "Known problems".

| Finding | The test |
|---|---|
| A-22 | Two people save a draft of one form. The second should be told; today the first person's questions vanish |
| A-25 | The same with Requirements |
| A-30 | A submit whose reply is lost, sent again. It should say the Application exists; today it says the CV failed |
| A-37 | A note whose reply is lost, sent again. There should be one note; today there are two |
| A-39 | A colleague publishes while you have unsaved Screening rules, and your save is refused. Your rules should still be there |
| A-41 | A Re-check while the embedder is down. Old scores should survive |
| A-59 | A Job title is saved but the reply is lost. The public page should show the new title; today it keeps the old one. The page must be cached first |
| A-61 | Sign-out while the API answers 5xx. Today the browser looks signed out and the old session still works. Fixed means those two are no longer true together; the owner hasn't chosen how |

Left out on purpose: A-45 and A-46 depend on timing and would report "looks fixed" by chance.

All in the browser, except A-41: the fixes for A-22 and A-25 will change the API's request, and a browser test won't need changing for that.

**Blocked by:** 09, 11

**Status:** ready-for-agent

- [x] The helper passes on today's result, fails with the finding's id on the fixed one, and fails as a broken test on anything else. All three are shown
- [x] `today` names the exact wrong result ("two notes"), never only "not the right one"
- [x] Everything before the result is outside the helper, so a broken setup fails the test
- [x] Each finding is reproduced as the ledger describes it. One that can't be reproduced is reported to the owner, and no test is added
- [x] The audit ledger names the test beside each finding

## Comments

**2026-12-26.** The helper is `apps/e2e/support/open-finding.ts` (7 unit tests beside it), the tests are `apps/e2e/tests/open-findings.spec.ts` (`@findings`, 8 tests). All eight findings were reproduced as the ledger describes them.

**How the helper looks.** `fixed` first, then `today`: while `fixed` waits for its 5 seconds, a page that is still on its way gets there. If both held, it looks once more, because the page may have changed in between. An error that isn't a failed assertion (a closed page, a typing mistake) fails the test as broken. Otherwise a mistake in `fixed` would read as "not fixed yet" for ever. A passing browser test therefore takes at least 5 seconds.

**Seen as fixed.** For each finding a rough fix was put in the product code, and each test failed with "A-.. looks fixed". All were restored.

| Finding | Rough fix |
|---|---|
| A-22 | 409 when the stored draft has a question the new list lacks (`forms.service.ts`) |
| A-25 | The same for Requirements (`jobs.service.ts`) |
| A-30 | "We already have your application" when a file isn't found (`applications.service.ts`) |
| A-37 | The same text on the same Application returns the stored note (`pipeline.repository.ts`) |
| A-39 | `key={published.version}` removed (`settings/page.tsx`) |
| A-41 | A failure of the embedder isn't stored (`embedding-match.service.ts`) |
| A-59 | The refresh rule of Open and Close, also with no reply (`app/actions/jobs.ts`) |
| A-61 | A 5xx throws, so "Couldn't sign you out" shows (`app/actions/auth.ts`) |

This found one mistake: the test of A-22 waited for a toast, but the form builder shows a refused save as an alert on the page. It would have failed as broken, not as fixed.

**Seen as broken.** With notes stored under another text (A-37) and Requirements stored as an empty list (A-25), both tests failed with "neither result is seen". That change also broke the preparation of A-41, which failed before it reached the helper.

**A-41 with the outage word in a new Requirement works** as ticket 11 expected: the scores survive the change of the Requirements, and the Re-check then replaces both with "embedder failed". The test compares the scores before and after the Re-check, so the change itself can't be what removed them.

**Times:** 80 of 80 passed with `--repeat-each=10` (1.6 min).

**A-59:** two visits to the public page cost one call to the API before the save, so the page was cached. Its two checks load the page themselves, because a refreshed page may come a second late.

**What the tests don't cover:** the second halves of A-22 (publishing a colleague's draft) and A-37 (a failed note lost while the next one is typed), and the Company settings of A-59. A fix with another kind of screen than the audit proposes can fail as a broken test instead of "looks fixed"; it can't pass unnoticed.
