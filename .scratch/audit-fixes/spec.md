# Audit fixes: the "Now" findings

Status: ready-for-agent

Covers the 19 findings marked "Now" in the [audit ledger](../api-audit/ledger.md), accepted by the owner on 2026-12-25: A-21, A-23, A-24, A-26, A-27, A-28, A-29, A-32, A-34, A-35, A-36, A-38, A-40, A-42, A-43, A-44, A-47, A-48, A-49.

The [audit report](../api-audit/2026-12-25/report.md) holds the evidence, the code locations and the documentation reference for each id (A-21 is in the ledger only). Read a finding there before building it. All 19 were checked against the code again at `91d54eb` and still hold.

## Problem Statement

When something small goes wrong, Farraza often makes it worse or hides it.

- **Members lose work or get no answer.** A Move from an old board undoes a colleague's reject. Saving a Job's title puts back an old description. A failed call replaces the whole page or just stops the spinner, and pressing "Create" again can make a second company or Job. A refused publish does not say why.
- **Applicants with a good CV are turned away or misread.** Some valid files are refused and deleted, a dropped connection leaves a CV unread for good, half an emoji blocks every submit, and a file the page says is gone is still sent.
- **One slow or broken part stops others.** A silent mail server holds sign-up for 90 seconds, a silent bucket holds a submit with no limit, a queue that misses its first connection never recovers, and a failed color request takes down an apply page.
- **The API is asked for more than it needs to be.** One sign-in anywhere clears every company's cached public pages, and common clicks send requests whose answers are already known. The API is billed per request and scales to zero.

## Solution

Saves change only what the person changed, and a Move from an out-of-date screen is refused with a clear message. Every failed call says what happened and what to do next, on a page that is still there. Good CVs are accepted and read. Slow services get a time limit, and a broken start is replaced by a new one. Public pages stay cached until something on them changes, and opening a Candidate or going back to the overview sends fewer requests.

## User Stories

**Working beside colleagues**

1. As a recruiter, I want my Move refused when a colleague has already moved that Candidate, so that I don't undo their reject or hire without knowing. (A-23)
2. As a recruiter, I want the board to show where the Candidate really is after a refused Move, so that I can decide again. (A-23)
3. As a recruiter, I want to move the same Candidate twice in quick succession, so that correcting my own slip is not mistaken for a colleague's change. (A-23)
4. As a recruiter, I want fixing a Job's title to leave its description alone, so that a colleague's rewrite survives. (A-24)
5. As a recruiter, I want clearing a Job's description to still remove it, so that I stay in control of the text. (A-24)
6. As an admin, I want renaming the company to leave its color and logo alone, so that public pages don't go back to an old look. (A-24)
7. As an admin, I want setting the color from the overview to leave the company name alone, so that one screen doesn't undo another. (A-24)
8. As an admin adding a company, I want the branding step to save only what I filled in, so that skipping a field changes nothing. (A-24)

**When a call fails**

9. As a Member, I want a failed page read to show a message with "Try again" while the sidebar stays, so that I can go somewhere else. (A-21)
10. As a Member, I want a clear Farraza page when the whole API is unreachable, so that I don't see the framework's own error page. (A-21)
11. As a visitor, I want the same clear page when a public page can't be loaded, so that I know to try again. (A-21)
12. As a recruiter, I want a failed form save to keep my questions on screen, so that I can save again. (A-27)
13. As an admin, I want a failed role change or removal to say so, so that I know the Member is unchanged. (A-27)
14. As a User, I want a failed sign-out to say so, so that I don't walk away signed in. (A-27)
15. As a User, I want sign-in, sign-up, forgot password and reset password to tell me when the call failed, so that I am not left with a form that does nothing. (A-27)
16. As a new User waiting to be added, I want "Check again" to keep the page when it fails, so that I can press it again. (A-27)
17. As a User whose session ended, I want to land on sign-in rather than read a connection error, so that I know what to do. (A-27)
18. As a recruiter, I want to be told that creating a Job may have worked when the reply was lost, so that I check before making a second one. (A-38)
19. As an owner, I want the same warning when creating a company, so that I don't end up with one I can't delete. (A-38)
20. As a recruiter, I want a refused publish to say which Screening rule or question is the reason, so that I can fix it. (A-26)
21. As a recruiter, I want closing a Job to take its apply page down even when the reply was lost, so that nobody fills in a form for a closed Job. (A-43)
22. As a recruiter, I want an opened Job or a newly published form to appear publicly even when the reply was lost, so that Applicants see what I chose. (A-43)

**Applying**

23. As an Applicant, I want a PDF with blank space before its header accepted, so that a harmless quirk doesn't cost me the Job. (A-28)
24. As an Applicant, I want a DOCX accepted wherever its list of contents sits, so that the program I wrote it in doesn't matter. (A-28)
25. As an Applicant, I want a file that really is the wrong kind refused with today's message, so that I can upload the right one. (A-28)
26. As an Applicant on a weak connection, I want my CV read again when the reader failed to load, so that my Application isn't marked "CV could not be read". (A-29)
27. As a recruiter, I want fewer Applications whose CV could not be read, so that Requirement checks cover more people. (A-29)
28. As an Applicant, I want a refused second file to leave my uploaded file in place and visible, so that what I see is what the company gets. (A-40)
29. As an Applicant whose CV contains broken characters, I want my Application to go through, so that a font problem doesn't block me. (A-44)
30. As an Applicant, I want the apply page to open without the company's color when only the color failed to load, so that I can still apply. (A-42)
31. As an Applicant, I want a submit to fail within about half a minute when storage is not answering, so that I can try again. (A-35)
32. As an Applicant, I want my uploaded files kept when storage timed out, so that trying again doesn't mean uploading again. (A-35)
33. As an Applicant, I want public pages to stay up while someone tries made-up addresses, so that I can apply. (A-36)

**Reliability and cost**

34. As a new User, I want sign-up to finish within about 10 seconds when the mail server is silent, so that I can carry on and ask for a new link later. (A-34)
35. As the owner, I want an API instance that can't reach the queue at start to be replaced, so that Re-checks and match scoring don't stop silently. (A-32)
36. As the owner, I want one company's sign-ins and saves to leave other companies' public pages cached, so that cost doesn't grow with every customer. (A-47)
37. As a User, I want the dashboard to show the right person and companies after signing in, signing out or switching, so that narrower refreshing changes nothing I can see. (A-47)
38. As a Member, I want opening a Candidate to need two requests fewer, so that it opens sooner. (A-48)
39. As an interviewer, I want to still see no Move control, so that my view is unchanged. (A-48)
40. As a Member, I want Back to the overview to show fresh data with one request fewer, so that my next click is quick too. (A-49)

## Implementation Decisions

No database schema change, no new dependency.

**Moves and saves**

- **A-23.** The Move request gains an optional `fromStageId`: the Stage the person was looking at. When it is not the Application's current Stage, the API answers the existing 409 "Someone else just moved this candidate". "Already in that stage" is still checked first, because it is the more useful message. Without the field, the API behaves as today. The conditional write stays.
  - The candidate sheet sends the Stage the server gave it. The board sends the column the card is shown in, **including the Member's own Move still in progress**. The server's column would give a false 409 on a second quick Move of the same card.
- **A-24.** Forms send only the fields that differ from what they loaded. A missing description means "leave it"; an empty one means "remove it". The form and the action change together, because today the action turns a missing description into an empty one.
  - Saving branding no longer requires a name. This covers all three callers: company settings, the overview's branding card and the add-company wizard. When nothing but a logo file changed, only the upload is sent.
  - Which fields to send is a pure function in the shared package, beside the existing logo-save plan.
  - Two people changing the same field still ends with the last save.

**Failed calls**

- **A-21.** Two error pages: one inside the dashboard, which keeps the sidebar, and one at the app's root, for when the dashboard's own frame or a public page fails. Both offer "Try again" through the `retry` prop of the installed Next.js version, which reads the data again (`reset` does not). Neither shows technical details.
- **A-27.** Every caller listed in the report catches a failed call, using the pattern the Job status buttons already have. Framework signals are rethrown **first**, because several of these actions succeed through a redirect, which arrives as a thrown error. Dashboard screens use their existing toast or form message. The sign-in, sign-up, password and onboarding pages have no toasts, so the message goes in the form. What the person typed stays.
- **A-38.** For creating a company or a Job, that message is: "This may have worked. Reload the page and check before you try again."
- **A-26.** Every refused or failed publish is shown as a toast with the text of the API's error list, which names the rule. The toast lives outside the form builder, so it survives the builder being rebuilt by the save inside Publish. Errors are still put on the questions when the builder is still there.
- **A-43.** Open, close and publish refresh the Job's public pages after every outcome except a clear refusal. The rule is a pure function in the shared package:

  | Outcome | Refresh the public pages? |
  |---|---|
  | Success, 409, any 5xx, no reply | Yes |
  | 400, 401, 403, 404, 429 | No |

  Leaving out 404 and 429 stops anyone from clearing another company's page by calling the action with its address. When there is no reply, the action refreshes and then **returns** a failure instead of throwing.

**Cached pages and requests**

- **A-47.** All 18 wide refreshes become a refresh of the dashboard's route group only. Actions that change a public page keep refreshing it by its own tag. Built together with A-43: today an unrelated sign-in hides A-43 by accident, and that stops here.
- **A-36.** The three public page reads (company, branding, Job) get their own limit of **1,000 requests per minute per route**, up from 100. Uploads and submits keep their limits. The audit asked for "much higher"; 1,000 is this spec's number. Built after A-47. It raises the bar and does not stop a larger script.
- **A-42.** The public layout catches a failed branding request, logs it and shows the page without the color. The catch goes **around** the cached read, not inside it, or "no color" would be cached for an hour. Framework signals are rethrown first.
- **A-48.** The Application detail response also carries the Job's Stages, its rating Criteria and the viewer's role, the way it already carries the viewer's id. The candidate page then stops asking for the company list and the Job. A company or Job the person can't see still ends in "not found".
- **A-49.** On return, the overview replaces the current address with itself, query included and without scrolling, instead of refreshing the whole dashboard. This relies on behaviour read from Next.js's source, so the comment and the web rules say to check it after each upgrade.

**Files and CVs**

- **A-28.** Two second looks, only when the first one fails:
  1. Nothing recognised: accept a PDF whose header follows leading whitespace. Only a PDF may be accepted this way, because the same check guards logos.
  2. A plain zip, **and** the slot allows a DOCX: read the whole file once and look again. Never more than that slot's own size limit, and one file at a time within a submit, because files are otherwise checked in parallel and would add up in memory.
- **A-29.** A read reports why it failed: the reader could not be loaded, time ran out, or the file is broken. The first two are retried once at "Try again" and once at Send, inside the existing 5-second wait. A broken file is not retried.
  - A retry at "Try again" fills empty answers as a first read does. A retry at Send only supplies the CV text and never changes answers that are being sent.
  - The reason stays in the browser. The submit's shape does not change.
- **A-40.** A refused drop only shows its message. The file already there stays, on screen and in the form.
- **A-44.** Cleaning CV text replaces each lone half of a surrogate pair with the replacement character. Whole emoji are kept.

**Time limits and startup**

- **A-34.** Mail gets about 3 seconds each to connect, be greeted and per command, 10 seconds for the message, and 10 seconds in total per send. The total also applies to password reset emails. A send that runs out is logged as today, and the dashboard reminder offers a new link.
- **A-35.** The storage client gets 3 seconds to connect, 10 seconds per request and 5 seconds of silence, and must fail rather than only warn. With the client's three attempts, the worst case is about 30 seconds (calculated, not measured). **A timeout is never treated as a bad file**, so nothing is deleted.
- **A-32.** At startup the API waits until both queues and both workers are connected. A failure stops the boot, so the host starts a new instance. The API therefore does not start while the queue's database is down.

**Documentation changed in the same commits**

- Web rules: the narrow refresh replaces the instruction to write the wide one; the overview's return behaviour; the two error pages.
- API rules: the public read limit, `fromStageId` and the longer Application detail.
- Database doc: a Move is also refused when the sender's Stage is out of date; the submit-time file check has second looks.
- ADR-0006 (one retry of a CV read) and ADR-0007 (startup waits for the queue): a short note in each.
- Audit ledger: each finding moves to Fixed with its commit.

## Testing Decisions

A good test checks what a caller can observe: accepted or refused input, the response, the message. It does not check how the code does it. The owner chose the **existing seams only** on 2026-12-25: no test setup is added to the web app, and web decisions that are pure logic move into the shared package.

**Shared package tests** (prior art: the logo-save plan, the CV text, the Requirement editor)

- A-24: one field changed, several, none, a cleared description, a value typed and then restored.
- A-43: every row of the outcome table.
- A-44: a lone first half, a lone second half, a whole emoji, and a cut at the length limit.
- A-23: the Move request with and without `fromStageId`.

**API service tests** (real service and policies, in-memory fake repository)

- A-23: current Stage, out-of-date Stage, no `fromStageId`, already in the target Stage, and an interviewer still refused. No service test covers Moves today, so this adds the first. Prior art: the rating and board specs.
- A-48: Stages, Criteria and role in the detail, for a recruiter and an interviewer. Prior art: the detail spec.
- A-28: file recognition for whitespace before a PDF header, whitespace before something else, and a zip that is not a DOCX. Then the submit: a DOCX recognised only on the whole read, a plain zip refused after one whole read, and no whole read for an image, video or audio slot. Prior art: the file recognition and applications specs; the fake storage already records each read.
- A-35: a storage read that throws deletes nothing. Same spec.
- A-34: both emails are sent with a time limit, and sign-up succeeds when the send fails. Prior art: the email verification and password reset specs.
- A-32: startup fails when any one of the two queues and two workers fails, and passes when all are ready. Prior art: the health check spec.

A-36 is a single route setting and gets no automated test.

**Written browser and local checks**, with results recorded in the ticket. Force each failure; do not assume a message is visible because the code sends it. An earlier save error was sent correctly and hidden behind the open sheet.

- A-21, A-27, A-38: with the API stopped, then with the browser offline, go through every caller in the report's list. Also check that sign-in, sign-up, sign-out and creating a company still redirect without flashing an error.
- A-26: remove a question that a Screening rule uses, then publish without saving first.
- A-24: with two tabs, change a different field in each. Also set a color on the overview, go back to Settings and rename.
- A-23: with two browsers, reject in one and Move in the other. Then move one card twice quickly in one browser.
- A-29: block the reader's download, pick a CV, unblock, then Send. Repeat with "Try again".
- A-40: upload a file for a question, then drop two at once.
- A-42: make only the branding request fail.
- A-43: drop the API's reply after it has closed a Job.
- A-48, A-49: count the requests in the API log before and after. Expected: 4 to 2 when opening a Candidate, 3 to 2 on Back to the overview.
- A-47: in a production build, load two companies' public pages, sign in elsewhere, load them again and see no new public API requests. **Repeat on a Vercel preview**, because Vercel's own cache was not part of the audit. Then check `/` and `/onboarding` after signing in and out.
- A-34, A-35: point the API at a local server that accepts connections and never answers, and time a sign-up and a submit.
- A-32: start the API with the queue's database stopped and see it exit; start the database and see the next start work.

## Out of Scope

- **Accepted for later:** the "Next" findings (A-22, A-25, A-30, A-37, A-39, A-50, A-51, A-52), the "Later" ones (A-41, A-45, A-46, A-53, A-54, A-55) and those without a date (A-05, A-06, A-20).
- **Waiting for the owner:** A-01, A-31, A-33. The time limit on reset emails does not settle A-33.
- An out-of-date form or Requirements page (A-22, A-25). Only Moves and single-field saves are covered here.
- Making "Create" safe to repeat with an id from the browser. A-38 only warns.
- A limit per visitor on public pages, which would sit in Vercel's firewall.
- A time limit on the web app's own calls to the API. It could cut off a cold start.
- Automated tests in the web app.

## Further Notes

- **Deploy the API before the web app** for A-23 and A-48. An older API answers 400 to `fromStageId`, and does not send the Stages the new candidate page needs.
- **Order:** A-47 with A-43, then A-36. A-21, A-27 and A-38 belong together.
- **Shared files.** Work on these findings touches the same files, so don't build them in parallel: A-24, A-43 and A-47 (Job and form actions); A-26 and A-27 (form builder); A-29 and A-40 (upload control); A-28 and A-35 (submit-time file check).
- **Noticed while writing, not an audit finding:** 13 existing dashboard components catch a failed call without first rethrowing framework signals, among them the Move controls, notes, ratings and the Settings editors. From Next.js's source, the redirect to sign-in still happens and at most a wrong "check your connection" message shows. This was read, not tested. It is left out here.
- The retry after a failed reader download (A-29) was measured in Chrome only. Check Safari and Firefox if available.
- Request counts in the audit came from small test apps with the same page structure, not from the real web app.
