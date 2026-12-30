# Feature backlog

Features I want to add to Farraza, ordered by priority within each section. Add new items at the bottom of the section that matches their priority, and move them when priorities change.

Priority levels: **High** (next up), **Medium** (soon), **Low** (nice to have, no rush).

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

**Built (2026-11-07):** Layer 2 is in: Requirements editor on the Settings tab, result stored at submit, the "Missing must-have" marker on the card, row and sheet (with a Requirements section on the sheet), and the Re-check button with progress. Checked end to end in a browser against the real API (ticket 09, `.scratch/keyword-match/screenshots/`). Open: whether Cloud Run has CPU always allocated (ADR-0007), the legal review, and no filter or sort on the marker yet.

**Designed and ticketed (2026-11-06):** spec and nine tickets in `.scratch/keyword-match/`, background work decided in ADR-0007 (BullMQ over Postgres, with two gates to pass first). Decided: manager-supplied keywords, a pure-function matcher, versioned Requirements, results stored at submit, and a manual Re-check for Applications that need it.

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

Rank candidates by topical similarity between the CV and each Requirement ("Best match" sort, strong or weak per Requirement). Advisory only, never auto-rejects.

Design in the grilling session of 2026-11-08; notes and measurements in [`.scratch/candidate-matching/layer3-embeddings-notes.md`](../.scratch/candidate-matching/layer3-embeddings-notes.md), spec in [`layer3-spec.md`](../.scratch/candidate-matching/layer3-spec.md).

- Needs a background embed step and vector storage (a `real[]` column with cosine in app code; pgvector only if cross-Job search appears).
- An `Embedder` interface over an HTTP API: Ollama (`qwen3-embedding:0.6b`) in development, Cloudflare Workers AI in production ([ADR-0010](adr/0010-workers-ai-in-production-and-scoring-inside-requests.md)).
- It shares Layer 2's Requirement list and versions, embeds each Requirement's `text` only, and stores a score per Application so "Best match" is a plain `ORDER BY`.
- Build only if Layer 2 does not rank well enough.
- **Cutoffs and chunking tested (2026-11-09 and 2026-11-18).** Now strong from 0.50 and weak below 0.42, on 200-character windows scored by the mean of the best two (`packages/shared/src/embedding-match.ts`, `CHUNKER_VERSION` 2). On 38 software-developer CVs and two Jobs (qwen3-embedding:0.6b) that gives balanced accuracy 0.638, against 0.595 for the old chunking with its own best cutoffs (strong 0.47, weak 0.415). The cutoffs only fit this chunking, so change them together, and run the re-embed command after deploying. Evidence: [ticket 12](../.scratch/embedding-match/issues/12-cutoff-testing-on-real-cvs.md). Limits: one rater (Claude, text layer only), two technical Jobs, the same 38 CVs, and the labels rank topic, not level (students with a topic match come out strong). Per-Requirement cutoffs did not beat one global pair, and the instruction prefix is worth keeping (wording variants are within noise). Retest if the model or the chunking changes, and on more Jobs before trusting the labels widely.

### Candidate list pagination

The candidate list returns every Application at once (nothing in `apps/api/src/applications` limits or pages it). With Jobs of up to 500 Applications that will get heavy. Split out of Layer 3 on 2026-11-08.

- Check how the board (all cards per stage) and the table each fetch before choosing offset or cursor paging.
- Once it lands, the list API must sort by Layer 3's stored score on the server.

### Job tiers and the Application limit

Split out of Layer 3 on 2026-11-08 (decided out of scope for that slice). The glossary already defines **Application limit** and **Edit limit**; Layer 3 ships with one fixed edit limit of 100 for every Job (`.scratch/candidate-matching/layer3-spec.md`).

- **Application limit:** the most Applications a Job accepts; at the limit the public apply page closes. Owner's figures: 200 on the standard tier and 500 on a more expensive one.
- **Edit limit per tier:** the number of Applications after which a Job's Requirements and other cost-driving settings lock. 100 for every tier for now; the owner expects more tier granularity later, so store the numbers on the Job and not as global constants once tiers exist.
- **Feature gating:** Layer 2 stays on every tier. Whether Layer 3 is limited to the higher tier is a pricing choice, not a cost one (about $0.02 per 500 candidates hosted); Layer 4 is where cost bites (roughly $7 to $14 for 300 candidates on Sonnet or Opus, `layers.md`). Decide gating in one helper function so changing it is a one-line edit.
- **Open:** how a Job gets its tier, whether it can be upgraded after the edit limit is hit, and where the tier lives (Job or company). Related: "Duplicate a locked Job as a new Job" in Low priority.

### Candidate matching, Layer 4: LLM scoring

Per-Requirement verdict with an evidence quote and a reason. The only layer that can say a Requirement is actually met, and the only one that costs real money (about $0.001 to $0.05 per candidate).

- Never on every application. Triggers: top N after Layer 3, a chosen stage, or on demand for one candidate.
- Guardrails: manual by default, cost estimate before a bulk run, monthly caps, results marked stale on Requirement edits, never auto-reject.
- Build only if reviewers need explanations.

### Re-check may stall when nobody is watching

**Settled (2026-12-30):** a Re-check no longer runs in the background. The open page asks for one short batch after the other, and its tooltip says to keep the page open (ADR-0010, `.claude/rules/api/background-work.md`). The text below is how it was.

Not yet confirmed: found by reading the code on 2026-12-25, never reproduced. The API on Cloud Run scales to zero and has no CPU between requests, while a Re-check is queued and worked on after its request returns. So a run may only advance while the Settings tab is polling, even though the tooltip says you can keep working. Scoring at submit has the same shape if Layer 3 is on.

- **First, test it:** on the deployed app, start a Re-check with enough Applications that it does not finish at once, leave the tab for a few minutes, then come back.
- **If it stalls:** options are running small Re-checks inside the request, or CPU always allocated (costs more). Details: [`.scratch/limits-audit/04-overview-background.md`](../.scratch/limits-audit/04-overview-background.md), optimisation 1.
- Do not slow the status polling before this is settled (ADR-0007).

### Request-based Cloud Run: move background work to Cloud Tasks

Cost idea from the scale and cost session of 2026-11-08. Not decided; to be looked at together before anything is built. It would supersede part of ADR-0007 (`docs/adr/0007-background-work-on-bullmq-over-postgres.md`), so it needs its own ADR first.

- **Why:** the API on Cloud Run with CPU always allocated (instance-based billing) costs about $47 a month for one 1 vCPU / 1 GiB instance, and about $98 for two. That is the largest fixed line at 10 to 50 companies. With request-based billing and minimum instances 0, the API's usage (roughly 70k to 345k requests a month, an estimate) would fit inside Cloud Run's free allowance (180k vCPU-seconds, 360k GiB-seconds, 2M requests a month, shared with the web app if it runs on Firebase App Hosting). That would take a 10, 30 or 50 company total from about $69, $78 and $159 a month to about $22, $32 and $61. Estimates, not measured.
- **The catch:** under request-based billing an instance gets CPU only while it handles a request. Cloud Run's docs say to use instance-based billing with minimum instances for background work (https://docs.cloud.google.com/run/docs/configuring/billing-settings). So the BullMQ worker of ADR-0007 would stall after the request that queued a job returns: Layer 2's Re-check progress and Layer 3's submit-time scoring would sit at "Scoring…". This is the open question ADR-0007 already lists (is CPU always allocated?), now answered for this option.
- **Option A (the one to look at):** turn each background job into an HTTP call to an internal route that Cloud Tasks delivers, so the work runs inside a request. Re-check becomes a chain of such calls. Items to settle together: how an internal route is authenticated (Cloud Tasks can attach an OIDC token, from memory, not checked), whether a task name can replace the stable `jobId` (`score-<applicationId>`) for dedupe, how Re-check progress is stored and shown, retry and backoff, and how a stalled run is noticed.
- **Option B:** Cloud Scheduler calls a "drain the queue" route every minute. Simpler, but jobs wait up to a minute.
- **Option C:** stay on instance-based billing and keep ADR-0007. No rework; costs about $50 to $100 a month more at these sizes.
- **Side effects to check:** with no worker polling Postgres all day, Neon compute may scale to zero between requests, which could save about $10 to $20 a month (estimate, Neon's autosuspend settings not verified). The first request after idle pays a cold start (Nest boot, not measured). The in-memory throttler restarts with the instance, so keep max instances at 1 (`.claude/rules/api.md`).
- **Not verified:** Cloud Tasks and Cloud Scheduler free allowances and prices (from memory), the idle minimum-instance rate, cold-start time, and whether one instance holds the load (never load-tested).
- **Decide before building:** whether the saving is worth the rework. Start on instance-based and move later is a fair answer.

### Legal pages: privacy, and maybe terms

Moved to later by the owner on 2026-12-30, out of the Workers AI work ([ADR-0010](adr/0010-workers-ai-in-production-and-scoring-inside-requests.md)). **Needed before the first real Applicant is scored in production:** their CV text goes to Cloudflare, and nothing tells them so yet.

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
