# 10: Release the beta

**What to do:** Bring tickets 01 to 09 to production in the right order. Every step is the **owner's**, to approve and do one by one. Spec: "Release".

The exact commands, and how an earlier release did it, are under "Release" in the last ticket of the Match rank spec (`.scratch/match-rank/issues/05-end-to-end-test-and-docs.md`).

**Blocked by:** 01 to 09. Also look at [ticket 10 of the free-tier spec](../../free-tier/issues/10-release-the-vector-change-and-clean-up-production.md): its change is on `staging` too, so a merge into `main` brings both. Release that one first, or do its database steps along with these.

**Status:** ready-for-human

- [ ] Count the Companies in production. They are part of the 20
- [ ] Look for Jobs with 100 or more Applications. They are full as soon as this is live
- [ ] Before the merge: `pnpm e2e --release` on `staging`, then `pnpm e2e --status`
- [ ] Preview the change of production's database. Expect only two new tables, `waiting_list` and `feedback`, unless the free-tier change is still to come. Stop if it lists anything else or asks about losing data
- [ ] Apply it, and check it with `prisma db verify`
- [ ] Set the number of Companies to 20 on Cloud Run. **The new API doesn't start without it**
- [ ] Set the contact address on Vercel. It will be public
- [ ] Merge `staging` into `main`, and wait until the new versions of the API and the web app are live. They deploy separately: if the web app is first, creating a Company can fail for a few minutes
- [ ] In production: the badge and the landing page show, and "Send feedback" adds a row to `feedback`. An Owner can't add a second Company. A dry run of the Waiting list command works

**Rollback.** The API and the web app can go back to the version before. The new table and the settings can stay, because the older version doesn't read them.

**Before marketing the app,** not before this release: the privacy page ([backlog](../../../docs/feature-backlog.md), "Legal pages"). Until it is live, a real Applicant's CV text can go to Cloudflare and nothing tells them so.
