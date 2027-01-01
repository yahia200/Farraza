# Feature backlog

Features I want to add to Farraza, ordered by priority within each section. Add new items at the bottom of the section that matches their priority, and move them when priorities change.

Priority levels: **High** (next up), **Medium** (soon), **Low** (nice to have, no rush), **Far future** (not for launch, not planned).

## High priority

Candidate matching: design notes in [`.scratch/candidate-matching/layers.md`](../.scratch/candidate-matching/layers.md) (draft, not yet a spec). Four layers, cheapest first. Everything except Layer 1's reject outcome is advisory.

### Candidate matching, Layer 1: Screening rules (first slice shipped)

The first slice is built (`.scratch/screening-rules/spec.md`, ADR-0005, `docs/db-schema.md` §3.5): Screening rules live on the Job, with reject and flag outcomes, for every question type except `file`, `url` and `repeating_group`. Decided in the grilling session of 2026-10-31 (the glossary calls them **Screening rules**); what the first slice delivered, and what is left:

- **Storage:** a Job-level `jobs.screening_rules` list keyed by question key, replaced whole by one `PUT` like Rating Criteria. `rejectWhen` and `rejectOptionIds` left the field `config` (old stored versions are tolerated and stripped).
- **Outcomes (built):** reject and flag (marker plus a generated reason, application stays put; shown on the board card, table row and candidate sheet, with a new `flagged` event). Reject wins over flag, every rule that fired is recorded, and rules are evaluated once at submit.
- **Types (built):** `single_select` (also an accept-list), `multi_select` (any-of, none-of-required, all-of), `number` (min, max, range), `date` (fixed or relative to the submission date), `short_text` and `long_text` (words: any-of, all-of, none-of, whole-word and case-insensitive), `yes_no` (as today). A blank answer never fires a rule. No guard on protected attributes: a manager may screen on any question.
- **Editor (built):** the **Settings** tab on the Job (`/settings`) hosts Screening rules and Rating criteria. Publishing a form version that drops a question a rule points to is blocked until the rule is removed.
- **Still to do (later slices):** move to a chosen non-final stage as an outcome, `repeating_group` rules (entry count, total duration, any-entry match), `url` rules, regex matching.

### Candidate matching, Layer 2: keyword match

Check that the CV mentions each Requirement's terms. Shows matched or not matched plus the terms found. Flags a missed must-have, never rejects. Layer 2 reads the CV only: text answers are Layer 1's (word rules on `short_text` and `long_text`).

**Built (2026-11-07):** Layer 2 is in: Requirements editor on the Settings tab, result stored at submit, the "Missing must-have" marker on the card, row and sheet (with a Requirements section on the sheet), and the Re-check button with progress. Checked end to end in a browser against the real API (ticket 09, `.scratch/keyword-match/screenshots/`). Open: the legal review. The marker can be filtered on since 2027-01-01 (`.scratch/candidate-filters/spec.md`); there is no sort on it.

**Designed and ticketed (2026-11-06):** spec and nine tickets in `.scratch/keyword-match/`, background work decided in ADR-0007 (since replaced by ADR-0010). Decided: manager-supplied keywords, a pure-function matcher, versioned Requirements, results stored at submit, and a manual Re-check for Applications that need it.

- Needs a Requirements list on the Job and CV text extraction (a scanned PDF must read as "unreadable", not "missing").
- Terms are manager-supplied keywords and synonyms (recommended) or auto-extracted.
- Matching in app code, or Postgres full-text search (not yet verified against the Prisma 8 contract).

### Repeating group full support

Adding the repeating group full support.

v1 shipped deliberately narrow (`.scratch/repeating-groups/spec.md`, "Out of Scope", and ADR-0004, "v1 limits"). "Full support" means widening these, none of which should break stored data. Pick from this list when this is scheduled:

- **Screening rules and matching:** Screening rules ignore groups and the schema refuses a rule on a sub-question. Rules over entries (entry count, total duration, any-entry match) are specified in Layer 1 of candidate matching, so build them together.
- **Sub-question types:** only `short_text`, `long_text`, `single_select`, `multi_select` and `yes_no` are allowed. Check whether `number`, `date` and `url` can now go inside a group (the v1 presets use free text for dates and years), and whether `file` or nested groups are worth allowing.
- **Builder:** recruiters can only insert presets and edit labels, help text, `required` and `maxEntries`. Missing: a blank group, adding, removing and reordering sub-questions, editing option lists, and saving their own presets.
- **Minimum entries:** `required` means at least one entry and there is no minimum setting.
- **Single-question presets** (for example notice period): the preset key design allows them, none ship.
- **Conditional logic** on sub-questions and groups.
- **Candidate list:** no columns, filters or search over group answers.
- **CV autofill:** preset keys are recorded so autofill can recognise a school or job title, but nothing uses them yet. Needs CV parsing from Layer 2.
- **Apply page:** a group is one step with entry cards, and the letter-shortcut choices only work on top-level steps.

## Medium priority

### Candidate matching, Layer 3: embeddings

Compares the CV with each Requirement by topic. **Built:** the resulting score is never shown; it breaks ties in the **Match rank** column of the candidate table, after the keyword matches of Layer 2 ([`.scratch/match-rank/spec.md`](../.scratch/match-rank/spec.md)). Advisory only, never auto-rejects.

Design in the grilling session of 2026-11-08; notes and measurements in [`.scratch/candidate-matching/layer3-embeddings-notes.md`](../.scratch/candidate-matching/layer3-embeddings-notes.md), spec in [`layer3-spec.md`](../.scratch/candidate-matching/layer3-spec.md).

- Needs an embed step and storage for the Requirements' vectors (a `real[]` column with cosine in app code; pgvector only if cross-Job search appears). Those of a CV are not stored ([ADR-0011](adr/0011-cv-vectors-are-not-stored.md)).
- An `Embedder` interface over an HTTP API: Ollama (`qwen3-embedding:0.6b`) in development, Cloudflare Workers AI in production ([ADR-0010](adr/0010-workers-ai-in-production-and-scoring-inside-requests.md)).
- It shares Layer 2's Requirement list and versions, embeds each Requirement's `text` only, and stores a score per Application, so a sort in the database can use it.
- Build only if Layer 2 does not rank well enough.
- **Chunking tested (2026-11-09 and 2026-11-18).** 200-character windows scored by the mean of the best two (`packages/shared/src/embedding-match.ts`) came closer to the marks than the chunking before it, on 38 software-developer CVs and two Jobs (qwen3-embedding:0.6b). Evidence: [ticket 12](../.scratch/embedding-match/issues/12-cutoff-testing-on-real-cvs.md). Limits: one rater (Claude, text layer only), two technical Jobs, the same 38 CVs, and the score ranks topic, not level. The instruction prefix is worth keeping (wording variants are within noise). Retest if the model or the chunking changes, and run the re-embed command after deploying such a change.
- **The labels and their cutoffs are gone (2026-12-30).** "Related" was right only 36% of the time, and the other two mostly repeated the keyword result.

### Say that the match rank is only a suggestion

Added by the owner on 2026-12-30, with the decision to replace the Strong, Related and Weak labels and "Sort by score" with a "Match rank" column in the candidate table. The column is built, and its header's tooltip says "A guide, not a verdict."

The product has to say that the rank is only a comparison, a suggestion of how close a CV is to the Job's Requirements next to the Job's other candidates. It is not a verdict on the person: someone is always first, even when nobody fits, and it compares topics, not depth of experience.

- **Open:** where else to say it: help pages, onboarding and the landing page. Tooltips don't open on touch, so a phone doesn't show the header's text.

### Check the match rank against real hiring decisions

Added on 2026-12-30: the owner chose to ship the rank without a human check and to measure it later. Until then it has only been compared with marks made by Claude on 38 test CVs.

- Once enough candidates have been moved forward or rejected, check whether those ranked high really do get further, and whether keyword matches first (the score only breaks ties) beats the score alone.
- Recruiters tend to open the top names first, so the result will flatter the rank a little.
- **Open:** how many decisions are enough, and whether the rank at the time of the decision has to be stored. It changes as people apply, so it can't be worked out afterwards from today's list.

### Candidate list pagination

The candidate list returns every Application at once (nothing in `apps/api/src/applications` limits or pages it). With Jobs of up to 500 Applications that will get heavy. Split out of Layer 3 on 2026-11-08.

- Check how the board (all cards per stage) and the table each fetch before choosing offset or cursor paging.
- Once it lands, the sort by Match rank moves to the database: `must_haves_matched`, then `nice_to_haves_matched` (both in `application_requirement_results`), then `score` (`application_match_scores`), each highest first, and a missing score after every score. A score counts only when it is `scored` and of the current Requirements version.
- The rank is over all active Applications of the Job, before any filter. So number them first and filter and cut the page afterwards, or the numbers change with the page. Those without a rank stay last in both directions. The rules are in `apps/api/src/pipeline/match-rank.ts`, and whether a Re-check is needed is also a question about the whole Job, not about one page.
- Filters run in the browser, over every Application already loaded (`filterCandidates` in `packages/shared/src/candidate-filters.ts`; decided on 2027-01-01). With pages they would only see one page, so they have to move to the server in the same change.

### Filter candidates by education

Narrow a Job's candidate list by degree, university and similar. Asked for on 2027-01-01, while designing the first candidate filters, which cover only Highlighted questions.

- The answers are sub-questions of the Education Repeating group (`education.degree`, `education.school`, `education.field_of_study` in `packages/shared/src/preset-keys.ts`). A group can't be a Highlighted question, so the candidate list doesn't get these answers today and the API has to send them.
- Degree is a select. School and field of study are free text, so one university can be written many ways.
- An Applicant can have several Entries. Decide whether any Entry may match or only the highest or latest one, and whether degree and school have to match in the same Entry.
- It needs the Education group on the Job's form. Decide what to show for a Job without it.

### Beta limits and waiting list

Decided on 2026-12-31 ([`.scratch/beta/decisions.md`](../.scratch/beta/decisions.md)) and built on `feat/beta`, not released yet ([ticket 10](../.scratch/beta/issues/10-release-the-beta.md)). The spec: [`.scratch/beta/spec.md`](../.scratch/beta/spec.md). One Company per Owner, 20 Companies in total with a waiting list, a verified email before creating a Company, 100 Applications per Job, a "Beta" badge and a feedback link.

### Job tiers and the Application limit

Split out of Layer 3 on 2026-11-08 (decided out of scope for that slice). The glossary already defines **Application limit** and **Edit limit**; Layer 3 ships with one fixed edit limit of 100 for every Job (`.scratch/candidate-matching/layer3-spec.md`).

- **Application limit:** the most Applications a Job accepts; at the limit the public apply page closes. Owner's figures: 200 on the standard tier and 500 on a more expensive one. During the beta it is 100 for every Job ("Beta limits and waiting list" above).
- **Edit limit per tier:** the number of Applications after which a Job's Requirements and other cost-driving settings lock. 100 for every tier for now; the owner expects more tier granularity later, so store the numbers on the Job and not as global constants once tiers exist.
- **Feature gating:** Layer 2 stays on every tier. Whether Layer 3 is limited to the higher tier is a pricing choice, not a cost one (about $0.02 per 500 candidates hosted); Layer 4 is where cost bites (roughly $7 to $14 for 300 candidates on Sonnet or Opus, `layers.md`). Decide gating in one helper function so changing it is a one-line edit.
- **Open:** how a Job gets its tier, whether it can be upgraded after the edit limit is hit, and where the tier lives (Job or company). Related: "Duplicate a locked Job as a new Job" in Low priority.

### Fit more into the free tier

Decisions, reasons and a suggested build order, from 2026-12-31: [`.scratch/free-tier/decisions.md`](../.scratch/free-tier/decisions.md). The spec: [`.scratch/free-tier/spec.md`](../.scratch/free-tier/spec.md).

- **Done:** the main Neon database is capped at 0.5 CU. Public pages stay cached for one week, and a save whose reply was lost refreshes them too. A file question allows at most 25 MB for video and 10 MB for documents and images. Files upload only on Send, one after the other, with progress, and an Applicant can try a failed upload again or go back. The vectors of a CV are no longer stored ([ADR-0011](adr/0011-cv-vectors-are-not-stored.md)), nor those of old Requirements versions; freeing the space in production is by hand ([ticket 10](../.scratch/free-tier/issues/10-release-the-vector-change-and-clean-up-production.md)).
- **Stays as planned after the beta:** 200 Applications per Job ("Job tiers and the Application limit" above). During the beta it is 100.
- **No limit** on open Jobs per Company.

### Cloud Tasks, if work ever has to outlive a request

**The background queue is gone (2026-12-30, [ADR-0010](adr/0010-workers-ai-in-production-and-scoring-inside-requests.md)).** Scoring runs inside the submit, and a Re-check inside short requests of the open page, so nothing needs Cloud Tasks today. This stays the first option to look at for work that doesn't fit in a request, such as Layer 4 or an automatic retry of a failed score. Not decided; it needs its own ADR first.

- **The catch it solves:** the API uses request-based billing, so an instance gets CPU only while it handles a request. Anything still running after the answer stalls, and nothing says so. Cloud Run's docs say to use instance-based billing with minimum instances for background work (https://docs.cloud.google.com/run/docs/configuring/billing-settings).
- **Option A (the one to look at):** each job is an HTTP call to an internal route that Cloud Tasks delivers, so the work runs inside a request. To settle: how the internal route is authenticated (Cloud Tasks can attach an OIDC token, from memory, not checked), whether a task name can stop the same job running twice, how progress is stored and shown, retry and backoff, and how a stalled run is noticed.
- **Option B:** Cloud Scheduler calls a route every minute that works through what is waiting. Simpler, but work waits up to a minute.
- **Option C:** instance-based billing with one instance always on: about $47 a month for 1 vCPU / 1 GiB, and about $98 for two (estimates from the scale and cost session of 2026-11-08, not measured). A queue inside the API would work again.
- **Keep max instances at 1** either way: the throttler counts in memory (`.claude/rules/api.md`).
- **Not verified:** Cloud Tasks and Cloud Scheduler free allowances and prices (from memory), cold-start time, and whether one instance holds the load (never load-tested).

### Legal pages: privacy, and maybe terms

Moved to later by the owner on 2026-12-30, out of the Workers AI work ([ADR-0010](adr/0010-workers-ai-in-production-and-scoring-inside-requests.md)). **Needed before the app is marketed** (owner, 2026-12-31; before that, the plan was before the first real Applicant is scored in production). The beta opens without it, so until it is live a real Applicant's CV text can go to Cloudflare and nothing tells them so.

- **A first version of `/privacy` exists in Git.** Commit `0262838` built it: the page, the links on the apply form and in the footer, the reserved company address `privacy`, and tests. To bring it back, run `git revert ff14005`, then check every statement against the code again. Ticket: [`.scratch/workers-ai/issues/05-privacy-page.md`](../.scratch/workers-ai/issues/05-privacy-page.md).
- **Questions for the owner first:**
  1. How long are Applications, CVs and other files kept? Nothing is deleted automatically today.
  2. How long are files kept that someone uploaded but never sent? They stay forever too.
  3. Whom does an Applicant contact about their data: Farraza (which address?), the company, or both?
  4. Can an Applicant ask for a copy or for deletion, and who does it? The app can't delete an Application.
  5. Are the production hosts Cloudflare, Neon, Google Cloud and Vercel? That comes from the repo's docs, not from the live accounts.
  6. Should the page name a legal entity, or the countries where data is stored?
  7. Should it also cover people with a Farraza account?
- **Known gap:** the link on the apply form opens a new tab, because the answers exist only in the open form. A browser that ignores new tabs loses them. Showing the text in a panel on the form would avoid that.
- **Before release:** a legal check of the text, and a check that no company already has the slug `privacy`.
- **Terms of service:** not written, and not decided whether one is needed.

## Low priority

### Screening rules: regex matching on text answers

A regex condition for `short_text` and `long_text` Screening rules, left out of Layer 1.

- A manager's pattern runs on the server against applicant text, so a backtracking engine (native `RegExp`) risks ReDoS. Use a linear-time engine such as `re2js` (pure-JS RE2 port); read its installed README and `.d.ts` first, it is not yet verified.
- Validate the pattern when the rule is saved, so a bad one is an editor error and never a failure at submit.

### Two-factor authentication (2FA) with TOTP

Let users protect their account with a time-based one-time password from an authenticator app (Google Authenticator, 1Password, etc.).

- Enrol: show a QR code / secret, confirm with a first valid code, then issue recovery codes.
- Sign-in: after the password (or Google) step, ask for the 6-digit code.
- Manage: disable 2FA, regenerate recovery codes.
- Note: `PrismaMfaStore` already exists in `apps/api/src/auth/` (wired in `auth.module.ts`), so check what the auth package already provides before designing anything new.

### Sign-in limits per email

Limit failed sign-ins per account, not only per visitor. Sign-in and sign-up already have per-visitor limits (`@Throttle` in `apps/api/src/auth/auth.controller.ts`: 10 sign-ins and 5 sign-ups per 10 minutes). That does not stop an attacker who guesses one account's password from many addresses (security review finding M-4).

- A second tracker keyed on the normalized email, or a failure counter in the database. `TrustedClientThrottlerGuard` (`apps/api/src/common/trusted-client-throttler.guard.ts`) overrides `getTracker`; read "Customization" and "Proxies" in `apps/api/node_modules/@nestjs/throttler/README.md` first.
- Don't hard-lock the account: anyone could lock a victim out by failing on purpose. Use a growing delay (backoff) or a challenge instead.
- Only worth building if credential stuffing shows up in practice.

### Cap concurrent password hashing

Bound how many password hashes run at once, so a burst of sign-in attempts from many addresses cannot exhaust memory or the thread pool (security review finding M-5). Each hash uses about 128 MiB (scrypt `logN: 17`) and runs on the libuv thread pool; an unknown email still pays for a full dummy hash, by design, so the response time does not reveal which accounts exist.

- Idea: at most 2 hashes at once, and extra requests get `503` with `Retry-After` instead of queuing. Read how `@nestjs/authentication` lets the app replace the `PasswordHasher` it builds from its `password` option before choosing where the cap goes (`apps/api/node_modules/@nestjs/authentication/dist/services/password-hasher.service.d.ts`).
- **Check first whether this is needed at all for a small team's app.** The per-visitor limits on sign-in and sign-up already bound each address. Weigh the cost of a distributed burst (rare for a small private tool) against the extra code and the chance of turning away real sign-ins.
- **Before lowering the hash cost:** `logN: 17` is the library's stated OWASP minimum (N=2^17, r=8, p=1). OWASP's Password Storage Cheat Sheet lists other scrypt settings that trade memory for CPU; read it before weakening anything (not yet verified). The security review's "logN 15 is fine" claim contradicts the library comment.
- Also check the memory size of the API's Cloud Run service (not in the repo): four concurrent hashes are about 512 MiB before Node itself.

### Duplicate a locked Job as a new Job

Let a recruiter copy a Job whose cost-driving settings are locked, to get a fresh, editable Job. Decided in the Layer 3 grilling session of 2026-11-08, and deliberately left out of the Layer 3 slice: a locked Job stays locked, and the UI only explains why.

- **Why it exists:** once a Job reaches its editing limit (the number of Applications after which the Requirements and the Layer 3 and 4 settings can no longer change), a recruiter who got them wrong has no way out. This is that way out. Note the two separate limits: the editing limit (settings lock) and the acceptance limit (200, or 500 on the premium tier; the apply page closes).
- **What to copy:** title, description, the form's latest published version, stages, Screening rules, Rating criteria, Requirements and the Layer 3 and 4 settings. Do not copy Applications, results or vectors.
- **Open:** what the copy's slug and status are, whether the original closes automatically, and whether duplicating is allowed on unlocked Jobs too (it probably is).

## Far future (not for launch)

### Candidate matching, Layer 4: LLM scoring

Moved here from Medium by the owner on 2026-12-30: not a launch feature.

Per-Requirement verdict with an evidence quote and a reason. The only layer that can say a Requirement is actually met, and the only one that costs real money (about $0.001 to $0.05 per candidate).

- Never on every application. Triggers: top N after Layer 3, a chosen stage, or on demand for one candidate.
- Guardrails: manual by default, cost estimate before a bulk run, monthly caps, results marked stale on Requirement edits, never auto-reject.
- Build only if reviewers need explanations.
