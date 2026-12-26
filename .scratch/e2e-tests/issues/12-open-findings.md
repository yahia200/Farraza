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

- [ ] The helper passes on today's result, fails with the finding's id on the fixed one, and fails as a broken test on anything else. All three are shown
- [ ] `today` names the exact wrong result ("two notes"), never only "not the right one"
- [ ] Everything before the result is outside the helper, so a broken setup fails the test
- [ ] Each finding is reproduced as the ledger describes it. One that can't be reproduced is reported to the owner, and no test is added
- [ ] The audit ledger names the test beside each finding

## Comments
