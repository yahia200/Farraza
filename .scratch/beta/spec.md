Status: ready-for-agent

# Beta: limits, waiting list and label

Written on 2026-12-31 from the decisions of the same day ([decisions.md](decisions.md)). Marked _(filled in)_: details Yahia was not asked about one by one. The tickets are in `issues/`.

Related: the glossary entries **Owner**, **Member**, **Beta**, **Waiting list**, **Application limit**, **Edit limit** and **Quiet job**, and the [free-tier spec](../free-tier/spec.md), whose week-long cache and upload on Send this builds on. No ADR is contradicted. The free-tier decision of 200 Applications per Job becomes 100 for the time of the Beta.

## Problem Statement

Farraza is ready for its first real companies, but nothing limits what they use, and all of them share one small free plan:

- **An account can create any number of Companies**, even with an email address that was never verified.
- **A Job accepts any number of Applications**, so one popular Job could use up the storage of everyone.
- **There is no way to say "not yet"** to a new company, or to remember who asked.
- **Nothing tells people that this is a beta**, what it costs, or where to send feedback.

A limit of one Company also makes a small mistake expensive. A Company's web address can't be changed and a Company can't be deleted, and today people see the address only after creating it.

## Solution

1. **Creating a Company** needs a verified email, is possible once per Owner, and stops when 20 Companies exist. The form shows the web address before the person confirms.
2. **A Waiting list** takes over when the Beta is full. People join with one click, and Yahia lets them in with a command, oldest first. Each of them gets an email and a reserved place.
3. **A Job is full at 100 Applications.** Applicants see that it isn't taking more, and HR sees it coming from 80 on.
4. **The app says that it is a beta:** a badge, "Free during the beta", and a link for feedback.

## User Stories

### Creating a Company

1. As a new User, I want to create my first Company right after verifying my email, so that I can start hiring.
2. As a User who hasn't verified their email, I want to be told so where I would create a Company, so that I know what to do.
3. As that User, I want to send the link again from the same place, so that I don't have to search for it.
4. As a User who signed up with Google, I want to create a Company without another email check.
5. As a User, I want to see the exact web address of my Company before I confirm, so that I notice a typo while I can still fix it.
6. As a User whose address was taken in the meantime, I want to be shown a new one, so that I never get an address I haven't seen.
7. As an Owner, I want "Add company" to be disabled with the reason in a tooltip, so that I don't fill in a form for nothing.
8. As an Owner, I want to be added to other Companies as a Member, so that I can help a partner or a client.
9. As a Member who owns no Company, I want to create my own, so that helping others doesn't use up my place.
10. As someone who already owns several Companies, I want to keep all of them, so that the Beta takes nothing away.
11. As a User who presses the button twice, I want one Company, so that a slow connection doesn't lock me out with a duplicate.
12. As someone joining a team, I want to sign up and be added at any time, so that a full Beta doesn't stop my company from working.

### Waiting list

13. As a User who finds the Beta full, I want to be told so clearly, so that I don't think something is broken.
14. As that User, I want to join the Waiting list with one click, so that I don't type what Farraza already knows.
15. As that User, I want an address I can write to, so that I can ask a question.
16. As a User on the Waiting list, I want to see that I'm on it when I come back, so that I don't wonder or join again.
17. As a User on the Waiting list, I want an email when it's my turn, so that I don't have to check.
18. As a User who was let in, I want my place to be reserved, so that nobody takes it before I read the email.
19. As a User on the Waiting list, I want to be added to someone's Company meanwhile, so that waiting blocks nothing else.
20. As a User who waited longest, I want to be let in first.
21. As the owner of Farraza, I want to let in the next few people with one command, so that I need no admin page.
22. As the owner of Farraza, I want to see who would be let in before anything changes, so that I don't email anyone by mistake.
23. As the owner of Farraza, I want to be told which emails failed, and to send them again without letting in more people.
24. As the owner of Farraza, I want to change the number of Companies without changing code.

### Full Jobs

25. As an Applicant, I want a full Job's page to say that it isn't taking more applications, so that I don't fill in a form for nothing.
26. As an Applicant who is already filling in the form, I want to hear it at Send before my files upload, so that I don't wait for nothing.
27. As an Applicant, I want that message not to blame the link or say that the Job was closed, because neither is true.
28. As a manager, I want a full Job to show "Full" in the job list and on the Job, so that I know why nobody new applies.
29. As a manager, I want to see "87 of 100 applications" when a Job is getting full, so that I can plan.
30. As a manager, I want a Job with few Applications not to show the limit, so that I'm not bothered by it.
31. As a manager, I want to keep reviewing, moving and rating people in a full Job as before.
32. As a manager, I want a full Job not to show up under Quiet jobs, because it is quiet for a reason I can't change.
33. As a manager, I want a full Job to accept Applications again by itself if the limit is raised.
34. As a manager, I want to be able to change Requirements until the Job is full.

### Beta label and promises

35. As a visitor, I want to see that Farraza is a beta and free for now before I sign up, so that I know what to expect.
36. As a visitor, I want to know that my data stays when the Beta ends and that I'll hear before limits or prices change.
37. As a Member, I want to see the beta label in the dashboard, so that I'm patient with rough edges.
38. As a Member, I want a feedback link that is always within reach, so that telling Farraza about a problem is easy.
39. As a Company, I want no beta label on my public pages, so that Applicants trust them.
40. As the owner of Farraza, I want to change the contact address without changing code.

## Implementation Decisions

### Order

Each part can ship on its own. Suggested order: creating a Company, the Waiting list (which needs the first), full Jobs, and the label. _(filled in)_

### Limits as settings

- **The number of Companies** is an environment variable of the API, a whole number of 0 or more. In production the API refuses to start without it, as it does for the mail server, so that a missing value never means "no limit" by accident. In development and unit tests, leaving it out means no limit.
- **One Company per Owner and 100 Applications per Job** are constants in the shared package, next to the Edit limit, because both apps show them.
- **The contact address** is an environment variable of the web app, required like the API's address. It also has to be in Turborepo's list of build variables.

### Creating a Company

- The API decides in this order, and each refusal carries its own code so that the web app never has to read the message:
  1. The caller already owns a Company: 409.
  2. The caller's email isn't verified: 403.
  3. The Beta is full and the caller has no reserved place: 409.
- **One Company per Owner is exact.** The check and the insert run in one transaction that first locks the caller's User row, so a second request waits and then finds the first Company. Prisma 8 has this lock built in (its Postgres query guide, "To read a row and then write it without another transaction changing it in between"). Use the variant that doesn't block foreign-key checks. _(filled in)_
- **The number of Companies may go over by one or two** when several people create one at the same moment. No lock protects it. Every existing Company counts.
- A database rule for "one Company per Owner" is not added, because existing Owners may keep several.
- Being added as a Member checks none of this.
- **The reasons are known before the form shows.** A small signed-in read answers whether the caller may create a Company, why not, and whether they are on the Waiting list. Only the two screens that create a Company call it, so ordinary dashboard pages cost no extra query. _(filled in)_
- The company switcher needs no new read: the caller's list of Companies already has their role in each. It disables "Add company" for an Owner, with the reason in a tooltip, using the app's existing pattern for disabled buttons.

### The web address before confirming

- Both screens that create a Company, onboarding and "Add company", first ask for the name, then show the address with "Create company" and a way back to the name. They share this step instead of each having their own. _(filled in)_
- A signed-in read turns a name into a free address, with the same rules as today: made from the name, a random ending if it is taken or reserved. It reserves nothing.
- Creating a Company accepts that address as an optional value, checked for its format and against the reserved names. If someone took it in between, the answer is a 409 with a code of its own, and the form shows a new address to confirm. Without an address the API picks one as today, so an older web version keeps working. _(filled in)_
- People can't type an address of their own. Mistakes noticed later are fixed by hand.

### Waiting list

- **Schema change:** one new table with the User, when they joined, when they were let in, and when the email about it was sent. A User is on it at most once, and the row goes when the User is deleted. The time of the email is an addition to the decided columns: without it, a failed email could not be found and sent again. _(filled in)_
- **Joining** needs a session and a verified email. It is refused for an Owner and while the Beta still has places. Joining twice answers the same as joining once and keeps the first date.
- **A reserved place** is a row with a date in "let in". It has no end date. It lets that User create a Company whatever the number of Companies is. Being an Owner afterwards is what stops a second one, so nothing has to be marked as used.
- **The command** takes a number of people and has a dry run that only lists them. It is built like the re-embed command: run by hand, with the API's environment, and never started by the API.
  - It takes people who are waiting, oldest first, and skips anyone who owns a Company by now. _(filled in)_
  - For each person it first records that they were let in, then sends the email, then records that it was sent. Marking is conditional, so two runs at once never take the same person twice.
  - It first sends the emails that failed in an earlier run, and these don't count towards the number. It reports how many people were let in, how many emails went out and which failed, and ends with an error code if any did. _(filled in)_
- **The email** uses the existing mail setup, its time limit and a template like the others. Its only link opens the screen for creating a Company, after sign-in if needed.
- Once the Beta is full, let people in instead of raising the number: a higher number is open to everyone, so newcomers could take the places.

**What people see where they would create a Company:**

| Situation                        | What they see                                                                |
| -------------------------------- | ---------------------------------------------------------------------------- |
| May create one                   | The name, then the address, then "Create company"                            |
| Email not verified               | "Verify your email first", with the button that sends the link again         |
| Beta full, not on the list       | "The beta is full", a "Join the waiting list" button and the contact address |
| Beta full, on the list           | "You're on the waiting list. We'll email you when it's your turn."           |
| Let in                           | The same as "May create one"                                                 |
| Already an Owner, by direct link | That each account can own one company during the beta, and a way back        |

On the onboarding page this replaces only the part under "I'm setting up my company". "I'm joining my team" works in every situation.

### Full Jobs

- A Job is full when it holds 100 Applications of any status. This is **worked out from the number, never stored**: the Job keeps its status "open", and a higher limit opens it again by itself.
- The number is read the way the Edit limit does it, counting no further than the limit. The Edit limit stays its own constant, also 100, because it may differ again after the Beta.
- **The API refuses** both the request for an upload link and the submit with a 409 and a code of its own. The check comes before the answers and files are looked at. A submit whose files are already uploaded can still be refused if the Job filled up in between; those files stay behind unused, like other abandoned uploads.
- **It may go over by one or two** when people send at the same moment. Submits to a Job don't wait for each other.
- **The public page:** the public Job answer says whether the Job is full. A full Job's page shows the Job's title and "This job isn't taking more applications." instead of the form. The page for closed and unknown Jobs stays as it is.
- **The form at Send:** the refusal ends the send, also from the upload screen, and shows the same sentence. It applies to all files, so no other upload is tried.
- **The cached page has to change when a Job fills up**, or it would offer the form for up to a week. The answer to a submit says if the Job is now full, and the web app then refreshes that Job's page. A refusal because the Job is full refreshes it too, which repairs a lost reply. Both use the softer refresh that leaves the person's own screen alone, or the Applicant's "Application sent" would be replaced. _(filled in)_
- A full Job's page is cached for hours, not a week, so that a raised limit shows soon. _(filled in)_
- The Company's public page keeps listing a full Job. Its own page says that it is full. _(filled in)_
- **In the dashboard,** "Full" takes the place of "Open" in the job list and on the Job, so that the same fact isn't shown twice. In the filters, a full Job still counts as open. From 80 Applications on, the Job shows a short line such as "87 of 100 applications". Closing and reopening work as before. _(filled in, except the wording and the number 80)_
- A full Job is never a Quiet job. _(filled in)_

### Beta label

- A small "Beta" badge on the landing page's header and in the dashboard's sidebar, inside the "Send feedback" button (changed 2026-12-31; before, beside the name Farraza at the top). None on a Company's public pages, the apply form or emails. _(where exactly: filled in)_
- "Send feedback" in the sidebar, near the account menu, for every role. It opens a form, and the message is stored in the table `feedback` (changed 2026-12-31; before, it opened an email).
- The landing page says "Free during the beta", that users will hear by email before limits or prices change, and that their data isn't wiped when the Beta ends. It names no date and no future price. Yahia approves the exact text.

### Release

1. Add the new table to the production database. It only adds, so the running API isn't affected.
2. Set the number of Companies (20) for the API and the contact address for the web app. **The new API doesn't start without the first one.**
3. Release the API, then the web app.

Before step 3, check how many Companies exist in production, and whether a Job already holds 100 or more Applications: it would be full at once.

### Documentation

- The guides for companies, the public form, the overview, jobs and the apply page, the environment and database docs, and the deploy notes change with the part that changes them. So does the glossary's **Quiet job**.
- Every new route needs its entry in the end-to-end lists of allowed roles, public routes and valid bodies.

## Testing Decisions

- **A good test here** checks what a person sees or what a caller gets: whether a Company exists, who is on the list, which email arrived, what the public page says. It doesn't check which helper was called.
- **The existing seams** cover almost everything, chosen by the repo's own table "Which test a change needs". The web app gets no unit tests, as decided earlier.
- **One addition, chosen by Yahia:** the end-to-end run starts a **second API** with the number of Companies set to 0, on the same test database. The main one gets a very high number, so that the other tests are never stopped. Tests call the second one directly. The web app keeps talking to the main one.

**1. End-to-end tests**

- _Creating:_ an unverified User is refused and may create after opening the link; an Owner is refused a second Company and can still be added to another; a Member without a Company can create one. In the races: one person sending two requests at once gets exactly one Company.
- _Web address:_ the address shown is the address created, on both screens.
- _Waiting list, on the second API:_ creation is refused; joining twice keeps one entry; the command lets in the oldest first, the email arrives and that person can create a Company while the next one still can't; a second run takes the next person.
- _Full Jobs:_ an Applicant who opened the form before the Job filled up is refused at Send without an upload, and the public page then shows the message. The Applicant who sends the last Application still sees "Application sent". Filling a Job needs 100 Applications, so make them directly in the test database, and send only the last ones through the API. _(filled in)_
- _Shared helpers:_ the helper that creates a Company needs an Owner with a verified email. The existing helper that reads test emails can provide the link. The test that saves data for the next release run uses it too.
- The role, separation and limit tests cover the new routes through their lists.

**2. API service specs on the in-memory repository**

- _Companies:_ each refusal with its code and their order, a reserved place, existing Owners of several, a taken or reserved address, and no limit when the setting is missing.
- _Waiting list:_ who may join, joining twice, and the command: order, dry run, a failed email that is sent again, and skipping Owners.
- _Jobs, applications and overview:_ the 99th, 100th and 101st Application; rejected ones count; refusing an upload link; when a submit reports that the Job is full; full Jobs left out of Quiet jobs.
- _Settings:_ production refuses to start without the number, as in the specs for the mail server.

**3. Repository specs** for the lock before the Company is created, and for counting no further than the limit.

**4. Unit tests of the shared package** for the check of a web address and the rule for "87 of 100".

**By hand in the browser pane:** every row of the table under "Waiting list", the badge, the tooltip and the count from 80 on, also on a phone width. For the full Beta, start the local API with the number set to 0.

## Out of Scope

- **The privacy page.** It doesn't hold up the Beta, but has to be live before the app is marketed. Until then, a real Applicant's CV text can go to Cloudflare without a notice.
- Changing a Company's web address, choosing one freely, deleting a Company, or handing it to another Owner.
- Deleting Applications to make room in a full Job.
- Different limits per Company or Job, tiers and payment.
- An admin page, a public form for the Waiting list, or leaving the list by oneself.
- Telling Applicants when a full Job accepts people again, or HR by email when a Job fills up.
- Limits on open Jobs, on Members or on Applications per day. All three were looked at and not wanted.
- Deleting uploaded files that no Application uses.
- What happens when the Beta ends.

## Further Notes

- **Why 20:** if each Company fills one Job with CVs of the maximum 5 MB, that is 10 GB, all of the free file storage. Most CVs are smaller, but a Company can open several Jobs and ask for other files, so 20 is no guarantee. Look at the storage from time to time.
- **People let in come on top of the 20.** Each group let in is a decision that the free plan can take them.
- **Not checked:** the number of Companies and of large Jobs in production.
- **The contact address** that Yahia gave will be public. It is only in the settings, so it can become an address at `farraza.app` later.
- **Vercel's free plan** is for non-commercial use only by its terms, as an earlier check found. Check this before the Beta takes money or real companies depend on it.
- References: [PostgreSQL, row-level locks](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS); the Postgres query guide in the installed `@prisma/orm-postgres` skills; Next.js's bundled docs for `cacheLife` and `revalidateTag` ("Client cache behavior"); Turborepo's bundled guide on environment variables.
