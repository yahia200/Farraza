# 07: Let people in from the waiting list

**What to build:** Yahia runs one command to let in the next few people, oldest first. Each gets an email and a reserved place, and can create their Company although the Beta is full. Spec: "Waiting list", stories 17, 18 and 20 to 23.

**Blocked by:** 06

**Status:** resolved

- [x] The command takes a number of people. It is run by hand with the API's environment, like the re-embed command, and the API never starts it
- [x] A dry run lists who would be let in, and changes and sends nothing
- [x] It takes the people who wait longest and skips anyone who owns a Company by now
- [x] For each person it records that they were let in, sends the email, then records that it was sent. Two runs at once never take the same person twice
- [x] Emails that failed in an earlier run are sent again first, and don't count towards the number
- [x] It reports how many were let in, how many emails went out and which failed, and ends with an error code if any did. A missing or wrong number changes nothing and explains the right use
- [x] The email uses the existing mail setup, time limit and template style. Its only link opens the screen for creating a Company, after sign-in if needed
- [x] Someone who was let in can create a Company whatever the number of Companies is, but only one. Their place has no end date
- [x] Service specs: order, dry run, a failed email that is sent again, skipping Owners, and a reserved place when the Beta is full
- [x] An end-to-end test on the second API: of two people waiting, the first is let in, gets the email and creates a Company, while the second still can't. A second run takes the second
- [x] The guides say how to run it, also against production, and to let people in instead of raising the number once the Beta is full
- [x] `pnpm check` passes

## Comments

Built on 2026-12-31. The end-to-end test is written and **not run** (ticket 10). The email's link was checked in a browser with a full Beta: signed in, and signed out as a Member of another Company, it ends on "Add company", and the Company can be created. Signing in with Google from that link was not tried.

- **The command** is `pnpm --filter api let-in -- [--dry-run] <number>`. `0` lets in nobody and sends only the emails still due (story 23). Any argument it doesn't know is refused, so a misspelled `--dry-run` lets nobody in.
- **Its first lines** name the database, the mail server and the link in the email, so that a wrong environment shows in the dry run.
- **Production:** `docs/deploy.md`, as a Cloud Run job from the API's image. Not tried. `--max-retries=0` is needed: Cloud Run would otherwise start a run with a failed email again, and let in more people each time.
- **The email's record is made under a lock on the row, held during the send.** A condition on the update alone let two runs both email the same person (seen with the lock taken out).
- **Someone let in who already owns a Company** gets no late email.
- **The link** is a small route of the web app, `/companies/start`. A signed-out visitor to `/companies/new` ends on `/dashboard` after sign-in, which for a Member of another Company is that Company. Sign-in now takes `?next=new-company`, a name from a fixed list.
- **When a run stops halfway:** before "let in" is saved, the person still waits (if the database had already received the update, it can still go through, and then the next case holds). After "let in" and before the email, the next run emails them first. After the email and before its record, the next run emails them a second time, with the same Message-ID, by which some mail services drop the copy. The same can happen when the mail server accepts an email but its answer is lost.
- **Checked on a scratch Postgres database** with a stand-in mail server on localhost: order, dry run, wrong arguments, Owners, failed emails, a silent and a missing mail server, 15 races of two or three runs, a kill at each of the three places, a lost database connection, and creating a Company with `MAX_COMPANIES=0`. The races failed when the lock or the condition was taken out.
