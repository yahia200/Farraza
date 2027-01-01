---
description: apps/api (NestJS 12 + Prisma 8) architecture and conventions
paths:
  - "apps/api/**"
  - "packages/shared/**"
---

# API architecture

Loaded when you work in `apps/api` or `packages/shared`. The shared facts and commands are in the root `CLAUDE.md`, Prisma 8 in `api/database.md`. For NestJS, prefer the `.d.ts` files in `apps/api/node_modules/@nestjs/*`; for Prisma, `apps/api/prisma-8.md` and `prisma <command> --help`.

**One guide per area.** A guide loads by itself when you read a matching file, but not when you only change one with a shell command such as `sed -i` (https://code.claude.com/docs/en/memory#path-specific-rules). So read the guide of your area before you change it:

| When you work on | Read |
|---|---|
| The schema, a query, a repository | `.claude/rules/api/database.md` |
| Email verification, password reset, Google sign-in, sessions, mail | `.claude/rules/api/auth.md` |
| Re-check | `.claude/rules/api/recheck.md` |
| Embedding match (Layer 3) and re-embedding | `.claude/rules/api/embedding-match.md` |
| The company overview | `.claude/rules/api/overview.md` |
| Companies: who may create one, the Waiting list, and the logo | `.claude/rules/api/companies.md` |
| Jobs: highlighted questions, Rating Criteria, Screening rules, Requirements | `.claude/rules/api/jobs.md` |
| Public apply: submitting, CV upload, attachments | `.claude/rules/api/public-apply.md` |
| The pipeline: moves, ratings, the board and detail payloads | `.claude/rules/api/pipeline.md` |
| Question types, highlights, ratings or groups in `packages/shared` | `.claude/rules/api/shared.md` |

## Layering per feature module

Each feature folder (`companies`, `jobs`, `forms`, `applications`, `pipeline`, `users`, `auth`, `overview`, and the Layer 3 folders `embedding` and `embedding-match`) follows the same layering:

- **Controller**: routing and param/DTO binding only. (`embedding/` and `embedding-match/` have none: they are services and a repository with no route of their own, covered in `api/embedding-match.md`. `embedding/` is the `Embedder` seam, its Ollama and Cloudflare implementations and `EmbeddingModule`, which provides the `EMBEDDER` token, `null` when Layer 3 is off; `embedding-match/` is Layer 3 scoring and the re-embed command.)
- **Service**: business rules, authorization checks, and mapping outcomes to HTTP exceptions.
- **Repository**: the only layer that touches `PrismaService` (exception: the `@nestjs/authentication` stores in `auth/`, see `api/auth.md`). It maps rows through local `toX()` functions into plain domain types and never returns raw ORM rows. A query that several repositories need is a plain function in `common/` that takes `prisma.db` (`common/application-counts.ts`).
- **`<feature>.ts`** (such as `company.ts`, `job.ts`, `pipeline.ts`): the domain interfaces and constants. For example, `DEFAULT_STAGES` lives in `jobs/job.ts`, and the `STATUS_FOR_STAGE`/`EVENT_FOR_STAGE` maps live in `pipeline/pipeline.ts`.
- **DTOs**: request bodies are validated by **Zod schemas from `@repo/shared`**, not class-validator.
  - A DTO file (`dto/*.dto.ts`) re-exports its schema and declares the DTO as a type: `export type CreateJobDto = CreateJobInput`.
  - Controllers attach the schema with `@Body({ schema: createJobSchema }) dto: CreateJobDto`. Import the DTO with `type`, which `isolatedModules` plus `emitDecoratorMetadata` require.
  - The global `StandardSchemaValidationPipe` (`main.ts`) validates every parameter that declares a schema and passes the parsed output to the handler.
  - Use `z.strictObject` for bodies, so unknown keys are rejected.
  - Failures return 400 `{ message, errors: [{ path, message }] }` via `common/validation-errors.ts`, the same shape services use for form and answer errors.
  - Docs: https://docs.nestjs.com/application/validation

The package is `"type": "module"`, so relative imports must use the `.js` extension (`import { X } from './x.js'`).

A service spec on a fake repository cannot fail on a wrong query. Where the SQL itself matters (which columns are read, one statement or several, a `LIMIT`), a `*.repository.spec.ts` runs the real Prisma client over `testing/recording-db.ts`, which records each statement instead of running it. Whether Postgres then answers what you meant shows only in an E2E test.

## Which test a change needs

| The change | Test |
|---|---|
| Pure logic in `packages/shared` | `*.test.ts` beside it |
| A business rule, a policy's roles, an error's status and text, a body's validation | Service spec on the fake repository |
| Which SQL is sent | `*.repository.spec.ts` |
| It is only right if Postgres, the guards, storage or email do their part | **E2E test** (`apps/e2e`, `e2e` skill) |

The last row in practice: a filter that decides who sees or counts what, a conditional write or unique index that settles two calls at once, a new role rule on a route, a rate limit, an email link. Write the spec too when there is a rule to test: it is faster and names the broken rule.

For a new or changed **route**, run `@separation` and `@roles`: they read every controller, so they call it without being told. They fail until a route that changes something has its allowed roles (`tests/roles.spec.ts`), until a public route or a company route without an id of its own is in the lists of `tests/company-separation.spec.ts`, and until its body is in `support/valid-bodies.ts`.

## Auth, tenancy, and authorization

1. **Authentication** is global. Session cookies come from `@nestjs/authentication`; `PrismaSessionStore` persists sessions in the `sessions` table and reads each one with its user in one statement, which it hands over as `session.extra.user` for `SessionAuth.validate` (no user there ends the session; the library keeps `extra` off `request.session`). Every route requires a session unless it is marked `@Public()`, as `AuthController` and the applicant-facing `PublicController` are. Get the user with `@CurrentUser()`.
2. **Tenancy**: company-scoped controllers are mounted at `companies/:companySlug/...` and use `@UseGuards(CompanyMemberGuard)`. The guard looks up the company by slug with the user's membership of it, in one statement, throws **404, not 403**, for non-members so that company existence isn't leaked, and sets `request.membership`. Read it with `@CurrentMembership()`. The resulting `Membership` (`{ userId, role, company }`) is the only path from a slug to a `companyId`. What the guard stores is a `CallerMembership`, which adds the membership's `id` and `applicationsSeenBefore`, so handlers that need them don't read the membership again.
3. **Authorization**: services call `await this.authorization.authorize(SomePolicy, 'action', user, membership, ...)`. Policies are `@Policy()` classes holding role checks (`CompanyPolicy`, `MemberPolicy` with role ranking, `JobPolicy`, `ApplicationPolicy`) and must be listed in their module's `providers`. Roles: `owner > admin > recruiter = interviewer`. Interviewers can read, add notes and rate, but can't edit jobs or move candidates.
   - **Every route declares its access** (`@nestjs/authorization` 1.x). Its global `AuthorizationGuard` refuses (401/403) a handler with no `@Can()`, `@Can.Anyone()` or `@Public()`. This app marks signed-in routes `@Can.Anyone()` per handler: "no permission checked at the route". Authentication, `CompanyMemberGuard` and the service's `authorize()` still apply. `@Can(Policy, ...)` can't use `request.membership`: global guards run before `CompanyMemberGuard`. `src/route-access.spec.ts` fails for an undeclared route.
4. **Tenant isolation**: every company-owned table has a `companyId`. Repositories filter by it (along with `jobId`) on reads, and copy it from the parent on inserts.

A global `ThrottlerGuard` allows 100 requests/min per route. The three public page reads (company, branding, Job: the GETs under `/api/public/`) allow 1,000/min per route, because the web app reads them inside a shared cache without the visitor's address (`apps/web/lib/public-jobs.ts`), so all visitors count as one; this raises the bar for a script trying made-up addresses, it does not stop a larger one. The public apply endpoint is tighter (5 per 10 min), as are the sign-in routes; starting a Google sign-in (`GET /api/auth/oidc/:provider/login`) is 20 per 10 min, because each call writes an `oidc_states` row, and `POST /api/feedback` is 10 per 10 min, because each call writes a `feedback` row. Apart from those page reads, limits are per visitor: `apiFetch` sends the visitor's address in `x-client-ip` plus `x-internal-secret`, and `TrustedClientThrottlerGuard` (`common/trusted-client-throttler.guard.ts`) uses that address only when the secret matches; otherwise it counts the caller's own connection. There is no Express `trust proxy`: the web app runs on Vercel (no fixed address) and the API on Cloud Run. The address comes from `X-Forwarded-For`, which Vercel overwrites with the real client address; `next dev` fills it from the connection. Counts are in memory, which is correct only while the API runs as a single instance (Cloud Run max instances = 1); more instances would need shared storage.

## Concurrency and error conventions

- Writes are **conditional**, not read-then-write. Example: `move` updates `where({ id, stageId: from.id })`, job `open`/`close` filter on the current status, and a draft update filters on `publishedAt IS NULL`. When the repository gets back `null`, the service throws `ConflictException` with a "reload and try again" message. The deliberate exceptions are saving a Job's Highlighted questions, a Job's rating Criteria and a Job's Screening rules: one unconditional `UPDATE` replaces the whole list, because each is a preference and last-write-wins loses no data (comments on `JobsRepository.replaceHighlightedQuestionKeys`, `replaceRatingCriteria` and `replaceScreeningRules`). A fourth is a Member's own Rating (`PipelineRepository.saveRating`): an upsert of the caller's own row, last-write-wins, whose worst case is a slightly wrong `previous` in the event.
- Two limits of the Beta are checked and then written without a lock, so that nobody waits for anyone else: the number of Companies (`CompaniesService.isBetaFull`, `api/companies.md`) and the Applications of a Job (`ApplicationsService.isFull`, `api/public-apply.md`). Requests at the same moment can go over by one or two, which is accepted.
- Where no condition or unique index can settle it, the transaction locks a row first: creating a Company locks its User (`CompaniesRepository.createWithOwner`). Use `forNoKeyUpdate()`, because `forUpdate()` also blocks the foreign-key checks of other writes (`references/queries-postgres.md` in the `prisma-8` skill).
- Unique-constraint races are caught with `isUniqueViolation()` (`common/db-errors.ts`, SQLSTATE 23505) and turned into `ConflictException`, or into a `'duplicate'` result.
- Slugs come from `slugify()` (`common/slugify.ts`). If the slug is taken, a random 4-hex suffix is appended, except to a Company address the User confirmed: `CompaniesService.create` then answers 409 `address_taken` (`api/companies.md`).

## Domain flow

1. **Company**: created together with an `owner` membership in one transaction, by a User with a verified email who owns none yet, while the Beta has places (`api/companies.md`). Members are added and removed under `MemberPolicy` rank rules.
2. **Job**: created in `draft` with six default stages (Applied, Screening, Interview, Offer, Hired, Rejected; see `DEFAULT_STAGES`). Stage `kind` is `normal`, `hired`, or `rejected`.
3. **Form** (`form_versions`): at most one draft per job, enforced by a partial unique index. Published versions are **immutable**: editing after publish creates a new draft with `version + 1`, and applicants always get the latest published version. A job can't be opened until a published form exists. Each version also has `cv_mode` (off, optional, required; ADR-0002), saved with `fields` (`saveFormSchema` takes both) and part of the public job payload. **Publish is blocked by Screening rules** (ADR-0005, `FormsService.publish`): the Job's stored `screeningRules` are checked against the draft; a dropped question, a changed question type or a removed option a rule uses is a 400 `{ message, errors: [{ path: 'screeningRules.<i>.questionKey' | 'screeningRules.<i>.condition.optionIds.<j>', message }] }` (messages name the rule's question and option; same `BadRequestException` shape as `saveDraft`). Drafts save freely; no rules, no check.
4. **Public apply** (`GET/POST /api/public/:companySlug/:jobSlug[/applications]`, in `applications/`):
5. **Pipeline** (`pipeline/`): kanban board, application detail, stage moves (the target stage's `kind` sets the application `status`), notes, and Ratings.

**Audit trail**: every state change (applied, auto-rejected, stage changed, hired/rejected, note added, rated) writes an append-only `ApplicationEvent` **in the same transaction** as the change. Stage names go in `data` so the history stays readable if stages are later renamed or deleted.

## `@repo/shared`

`auth.ts`, `companies.ts`, `jobs.ts`, `applications.ts` and `recheck-progress.ts` hold the request-body schemas. The API validates with them and the web forms reuse them. Rebuild the package after changing them (`pnpm --filter @repo/shared build`), because the API imports its `dist/`.
