# 07: Let people in from the waiting list

**What to build:** Yahia runs one command to let in the next few people, oldest first. Each gets an email and a reserved place, and can create their Company although the Beta is full. Spec: "Waiting list", stories 17, 18 and 20 to 23.

**Blocked by:** 06

**Status:** ready-for-agent

- [ ] The command takes a number of people. It is run by hand with the API's environment, like the re-embed command, and the API never starts it
- [ ] A dry run lists who would be let in, and changes and sends nothing
- [ ] It takes the people who wait longest and skips anyone who owns a Company by now
- [ ] For each person it records that they were let in, sends the email, then records that it was sent. Two runs at once never take the same person twice
- [ ] Emails that failed in an earlier run are sent again first, and don't count towards the number
- [ ] It reports how many were let in, how many emails went out and which failed, and ends with an error code if any did. A missing or wrong number changes nothing and explains the right use
- [ ] The email uses the existing mail setup, time limit and template style. Its only link opens the screen for creating a Company, after sign-in if needed
- [ ] Someone who was let in can create a Company whatever the number of Companies is, but only one. Their place has no end date
- [ ] Service specs: order, dry run, a failed email that is sent again, skipping Owners, and a reserved place when the Beta is full
- [ ] An end-to-end test on the second API: of two people waiting, the first is let in, gets the email and creates a Company, while the second still can't. A second run takes the second
- [ ] The guides say how to run it, also against production, and to let people in instead of raising the number once the Beta is full
- [ ] `pnpm check` passes
