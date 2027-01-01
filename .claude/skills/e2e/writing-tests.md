# Writing an E2E test

Tests are `apps/e2e/tests/*.spec.ts`. The comment at the top of each file in `apps/e2e/support/` says how to use it, so read the helper before you use it, and extend it with a small option rather than writing a second one. Addresses, toasts and the steps of the apply form are in `support/pages.ts`. The reasons behind the setup are in `.scratch/e2e-tests/spec.md`.

## The rules

1. **Own data.** Each test makes its own Company, Users and Jobs through the API (`support/data.ts`), with random names. Nothing is shared or cleaned up, so any order and any number of workers works.
2. **Own visitor.** Sign-up and submit allow 5 calls per 10 minutes per visitor address. `ApiClient`, `page` and `newVisitor()` each have their own. Anything else that calls the API needs one from `support/visitor.ts`.
3. **Found as a person finds it, checked as a person sees it.** `getByRole` with the visible name; then a page, a response, an email (`support/mail.ts`) or a downloaded file. The database is written by two helpers only, `support/ageing.ts`, for rules about hours or days and for who waits longest on the Waiting list, and `support/fill-job.ts`, for a Job with up to 100 Applications, and read by two, `support/stored-vectors.ts` and `support/stored-feedback.ts`, for rows that no page or route shows.
4. **Wait for a result, never for a time.** `expect(locator)` waits by itself; for the API use `expect.poll`, or `toPass` with a `timeout`: without one it goes on until the test's 30 seconds are over, and hides a result that came too late.
5. **Invented people only.** CVs come from `support/cvs.ts`. `test/cvs/` holds real people's CVs: never open it.
6. **One tag**, the area's: `{ tag: '@apply' }`. `@smoke` is the main journey alone. A new tag needs a line in the list of areas in `SKILL.md`; a unit test compares them.

Tests that use a page import `test` and `expect` from `support/browser.ts`. API-only tests import them from `@playwright/test`.

## Prove that it can fail

A test counts once you have seen it fail for the right reason. Break the product code it protects (drop the condition from the `UPDATE`, remove the guard, take out the `updateTag`), run it with a build, read the failure, restore the code, and check that `git diff` shows no product change. Often a second safeguard holds, and the test stays green until both are gone. Write down what you broke.

Then run it with `--repeat-each=10`.

If the test shows that the app is wrong, the expected result stays: report the fault. For a problem that the owner knows about and leaves open, use `openFinding` (`support/open-finding.ts`).

## Tools for the hard cases

| To test | Use |
|---|---|
| A call that fails, is slow, or loses its reply; how many calls a page makes | The `faults` fixture (`support/faults.ts`) |
| Two people, or two tabs | `newVisitor(company.recruiter)` for each person; `context.newPage()` for a tab |
| Two calls at once | `Promise.all`, ten races in one test (`tests/races.spec.ts`). A pass makes a race bug unlikely, it doesn't rule one out. Under load the second call can arrive after the first one's work is done, so state the right result for that order too |
| A public page that must change at once | `fillCache` (`support/public-pages.ts`) before the change: it proves that the page comes from the cache |
| The Beta being full | `person.api.onFullBeta()` (`support/api.ts`): the same person on the second API, where the number of Companies is 0. The web app doesn't use that API, so there is no page to look at. The command that lets people in: `letIn('1')` (`support/let-in.ts`), after `makeWaitLonger`, because the list is one for all tests. Repeat such a test with `--workers=1` |
| The embedder failing | `startOutage()` (`support/embedder.ts`) |
| Every route of the API | `support/routes.ts` reads them from the controllers, for `@separation` and `@roles`. What a new route needs there: `.claude/rules/api.md`, "Which test a change needs" |

## Traps

**These pass without testing anything**

- A forgotten `await` before `expect(locator)`, or before `validBody(...)`, which is async. No linter here catches it.
- `toHaveCount(0)` or "not visible" on a page that hasn't loaded, or on a name that was changed. First see something that proves the page is there, or see the control as someone who has it.
- A fault rule that matched the wrong call. Check `requests()` of the rule.

**Finding things**

- The board's desktop and phone layouts are both in the DOM, and so is the previous page after a navigation. `getByRole` skips what is hidden; `getByText` and `getByLabel` need `.filter({ visible: true })`.
- Candidate links need `exact: true`: "Call {name}" and "Email {name}" match too.
- A toast is a `dialog` named by its title. `alert` also matches the email reminder and Next.js's route announcer, so look for the whole text.
- The apply page has no headings, except on the progress screen of a Send: use `shown` (`support/pages.ts`).
- A closed select's text ends in "▼": use `toContainText`.

**What the app does**

- Opening a Candidate in the browser marks the Application as seen for that Member (`GLOSSARY.md`, "Unseen"). Reading it through the API doesn't.
- Applying twice is detected by email **and** by phone number. `submission({ name })` gives new ones.
- A `cvText` under 100 characters gives a CV that can't be read.
- An Application is scored before its submit is answered, so read its state without waiting: `embeddingMatch.state` of the detail (`GET .../applications/:id`), which nothing on screen shows. If the embedder fails, it is `not_scored` with the reason `embedder_failed` at once and stays so until a Re-check.
- Cached public reads carry no visitor: match them by `company` in a fault rule.
- `ApiClient` goes straight to the API, past the fault proxy.
- Signing in as someone else within 0.3 seconds of a sign-out hits a known app fault (A-65 in `.scratch/api-audit/ledger.md`). Type at a person's pace there.
