# Beta: decisions

Session of 2026-12-31. The goal: open Farraza as a beta, with limits that keep all companies together inside the free plans.

How to build it: [spec.md](spec.md). No code was changed in this session. Yahia answered every question below. The words Owner, Member, Beta, Waiting list, Application limit and Edit limit are defined in [GLOSSARY.md](../../GLOSSARY.md).

## At a glance

| #   | Topic                       | Decision                                                                     |
| --- | --------------------------- | ---------------------------------------------------------------------------- |
| 1   | Companies per account       | Own at most one; being a Member of others stays unlimited                    |
| 2   | Companies in total          | 20, then "The beta is full"                                                  |
| 3   | Email verification          | Needed before creating a Company                                             |
| 4   | Applications per Job        | 100, the same for every Job                                                  |
| 5   | Edit limit for Requirements | Stays at 100                                                                 |
| 6   | Full Job, for an applicant  | "This job isn't taking more applications."                                   |
| 7   | Full Job, for HR            | Stays open, marked "Full"; a short note from 80 Applications on              |
| 8   | Mistakes in a Company       | Show the web address before confirming; Yahia fixes the rest by hand         |
| 9   | Beta label                  | A badge on the landing page and dashboard, a feedback link in the dashboard  |
| 10  | Waiting list                | Stored in the database, joined with one click, let in oldest first           |
| 11  | How strict                  | One Company per account is exact; the other limits may go over by one or two |
| 12  | Promise to users            | "Free during the beta", notice before changes, no data wiped at the end      |
| 13  | Privacy page                | Doesn't hold up the beta; needed before marketing the app                    |

## Decided

### 1. One Company per Owner

A User can own at most one Company, and can still be added to any number of others. Someone who already owns several keeps them but can't add more.

- **Why:** it limits what people create without breaking teamwork.
- **Rejected:** belonging to only one Company in total. An Owner could then never help in a second one, and adding someone by email would fail if they already belong to one.
- **What they see:** "Add company" is disabled, with the reason in a tooltip. Someone who is only a Member can still use it.

### 2. At most 20 Companies

Every existing Company counts, the demo company too. When 20 exist, nobody new can create one without being let in from the Waiting list. Joining an existing Company always works.

- **Why:** all Companies share one free plan, so a limit per account doesn't protect it. If each of the 20 fills one Job with CVs of the maximum 5 MB, that is 10 GB, all of the free file storage. Most CVs are smaller, but other files and Jobs come on top, so keep an eye on the use.
- **Where:** an environment variable, so the number can change without a code change.
- **Rejected:** no total limit, and invite codes (more to build).

### 3. A verified email before creating a Company

Today the dashboard only shows a reminder. Google accounts already count as verified.

- **Why:** made-up addresses would get around the limit of one Company.
- **What they see:** "Verify your email first", with a button to send the link again.

### 4. 100 Applications per Job

The same for every Job, without tiers. Applications of any status count, rejected ones too. This replaces the 200 of the [free-tier decisions](../free-tier/decisions.md) for the time of the beta.

### 5. The Edit limit stays at 100

Requirements stay editable until the moment the Job is full.

- **Why:** simpler for HR than locking them earlier, such as at 50.

### 6. What an applicant sees when a Job is full

A message of its own: "This job isn't taking more applications." Someone who is already filling in the form gets it at Send, before any file uploads.

- **Why:** the page for closed Jobs says the link may be wrong, which isn't true here.

### 7. What HR sees when a Job is full

The Job stays open and is marked "Full". From 80 Applications on, a short note shows the count, such as "87 of 100 applications".

- **Why:** if the limit goes up later, the Job accepts Applications again by itself. Closing it automatically would need someone to reopen it.
- **During the beta, full is final:** Applications can't be deleted.

### 8. Mistakes in a Company

The form shows the web address before the person confirms. Anything else is fixed by hand.

- **Why:** the name can be changed later, but the address can't and a Company can't be deleted. Until now people could simply create another one.
- **Rejected:** letting Owners change the address (breaks shared links) or delete the Company (deletes applicants' data).

### 9. Beta badge, feedback and contact

- A small "Beta" badge on the landing page and in the dashboard. Nothing on the public apply pages, where it could make applicants doubt the company.
- "Send feedback" in the dashboard opens a form with one text box. The message is stored in the table `feedback` with who sent it, when, and the page they were on (changed 2026-12-31; before, it opened an email).
- The same address appears with "The beta is full". It is a setting, not text in the code, so it can later become an address at `farraza.app`. Yahia gave the address to start with, and it will be public.

### 10. The Waiting list

- **Who:** people who are signed in with a verified email. They join with one click and are asked nothing.
- **Letting people in:** a command such as "admit 5" lets in the next people, oldest first, and emails them. The existing `reembed` command is the pattern.
- **Their place is reserved:** someone let in can create a Company even though 20 exist. So once the beta is full, let people in instead of raising the limit, or newcomers could take the places.
- **Storage:** a small table of its own with the account, when they joined and when they were let in. An entry disappears with its account.
- **Rejected:** a public email form (open to bots), telling everyone at once (unfair to those who waited longest), an admin page (too much for 20 Companies), asking for the company's name (it wouldn't change who gets in), and columns on the users table (harder to remove after the beta).

### 11. How strict the limits are

When two requests arrive at the same moment, one Company per account must hold exactly. The 20 Companies and the 100 Applications may go over by one or two.

- **Why:** a double click must never create two Companies, but a 101st Application does no harm. Making it exact would make simultaneous submits to a Job wait for each other.
- **How:** lock the account's row while creating the Company ([PostgreSQL, row-level locks](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS)).
- **Rejected:** a unique index on Owners. It is simpler, but clashes with letting existing Owners keep several Companies.

### 12. What users are promised

- "Free during the beta" on the landing page, without an end date or future prices.
- An email before limits or prices change.
- Their data isn't wiped when the beta ends.

### 13. The privacy page comes before marketing

The beta opens without waiting for it. It must be live before the app is marketed.

- **The risk until then:** anyone who finds the site can create a Company and receive real applicants. Their CV text goes to Cloudflare, and nothing tells them so.
- **Rejected:** starting with a limit of 0 Companies until the page is live.
- What is still open about the page: [backlog](../../docs/feature-backlog.md), "Legal pages".

## Looked at and not suggested

- **A limit on open Jobs per Company:** decided against in the free-tier session, and limits 2 and 4 help.
- **A limit on Members:** they cost almost nothing, and it would discourage teams.
- **A limit on Applications per day:** it would turn applicants away and save little.

## Watch out when building

- **Public pages are cached for a week** (`apps/web/lib/public-jobs.ts`). A Job that fills up has to refresh its page, or the form keeps showing. The API must refuse at Send whatever the page shows.
- **Uploads come before the submit.** The check has to be in the request for an upload link too, not only in the submit.
- **Existing Jobs with 100 or more Applications** are full as soon as this ships. How many there are in production was not checked.
- **The end-to-end tests create many Companies**, with accounts that may not be verified (`apps/e2e/support/data.ts`). They need a high limit and verified accounts.
- **A missing limit in production** must not silently mean "no limit". `SMTP_URL` in `apps/api/src/config/env.schema.ts` shows how to require a variable only there.
- **The new table** needs `prisma db update` on the production database, by hand and before the code that uses it.
- **Locking a row:** Prisma 8 has it built in (`forUpdate()` and `forNoKeyUpdate()` inside a transaction; `references/queries-postgres.md` in the skills of `@prisma/orm-postgres`).
