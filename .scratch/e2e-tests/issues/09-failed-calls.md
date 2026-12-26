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

- [ ] Every point above
- [ ] A rule in one test doesn't affect another running at the same time, shown by a test
- [ ] With no rules, the main journey behaves the same through the proxy: uploads, logos, cookies and redirects included
- [ ] Each test checks that its rule was really used, so a rule that matches nothing can't pass
- [ ] Seen failing for the right reason: record what was broken

## Comments
