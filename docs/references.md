# Documentation references

Use the local docs first: they match the installed version. Paths are relative to the repo root; pnpm gives each workspace its own `node_modules`. Where a package ships only a README, its type definitions (`.d.ts`) in the same folder are the most accurate API reference. Bump the versions here when you upgrade.

| Tool | Version | Local (version-matched) | Online |
|---|---|---|---|
| Turborepo | 2.11.17 | `node_modules/turbo/docs/` (start at `README.md`). Read before changing `turbo.json`; see root `AGENTS.md`. | https://turborepo.dev/docs |
| pnpm | 12.30.1 (the `packageManager` in the root `package.json`) | `pnpm help` and `pnpm <command> --help` (authoritative) | https://pnpm.io |
| Next.js | 16.5.3 | `apps/web/node_modules/next/dist/docs/` (`01-app/` for the App Router). Read before writing web code; see `apps/web/AGENTS.md`. | https://nextjs.org/docs |
| NestJS (core, common, config, testing, CLI) | 12.7 (config 12.1, CLI 12.1) | READMEs only, so use the `.d.ts` files in `apps/api/node_modules/@nestjs/*` | https://docs.nestjs.com |
| `@nestjs/authentication`, `@nestjs/authorization` | 1.1.0 / 1.0.0 | Each `README.md` (quick start) plus its `.d.ts` files. These are young packages. | https://docs.nestjs.com/security/authentication, https://docs.nestjs.com/security/authorization |
| `@nestjs/mail` | 1.0.1 | `apps/api/node_modules/@nestjs/mail/README.md` (overview only), so use the `.d.ts` files in `apps/api/node_modules/@nestjs/mail/dist/` (module options: `interfaces/mail-module-options.interface.d.ts`); worked examples in `docs/nestjs/auth.md` ("Verify email addresses"). A young package. | https://docs.nestjs.com/application/mail |
| `@nestjs/throttler` | 6.8.0 | `apps/api/node_modules/@nestjs/throttler/README.md` (full guide) | https://github.com/nestjs/throttler |
| `pg` (development only: `apps/api/src/testing/recording-db.ts`; Prisma brings its own for the running API) | 8.23.1 | types in `apps/api/node_modules/@types/pg/index.d.ts` (`Pool`) | https://node-postgres.com/apis/pool |
| Prisma ORM (`@prisma/orm-postgres`) | 8.0.1 | the skill in `.claude/skills/prisma-8/` (start at `SKILL.md`), `apps/api/prisma-8.md`, and the generated types in `apps/api/src/prisma/contract.d.ts` | https://github.com/prisma/orm |
| Prisma CLI (`prisma`) | 8.0.1 | `prisma <command> --help` (authoritative); `apps/api/node_modules/prisma/README.md` | https://github.com/prisma/prisma-cli/blob/main/docs/README.md |
| Nest Standard Schema validation | 12.7 | `apps/api/node_modules/@nestjs/common/pipes/standard-schema-validation.pipe.d.ts` | https://docs.nestjs.com/application/validation |
| React Hook Form, `@hookform/resolvers` | 7.94 / 7.0 | `.d.ts` in `apps/web/node_modules/react-hook-form` | https://react-hook-form.com, https://ui.shadcn.com/docs/forms/react-hook-form |
| Zod | 4.6.7 | `packages/shared/node_modules/zod/README.md`, or `apps/api/node_modules/zod/` (also a direct `apps/api` dependency, for the env schema and API-only query schemas); types in `v4/classic/schemas.d.ts` | https://zod.dev |
| TypeScript | 6.0.3 (`packages/shared`, `apps/api`, `apps/web`); 7.1.2 (root `package.json` devDependency only) | `lib.esnext.temporal.d.ts` and the other libs in `apps/api/node_modules/typescript/lib/` | https://www.typescriptlang.org/docs/ |
| `temporal-polyfill` (web only) | 1.0.9 | `apps/web/node_modules/temporal-polyfill/README.md`; loaded in `apps/web/instrumentation-client.ts` (decision: question-types ticket 01, Owner decisions) | https://github.com/fullcalendar/temporal-polyfill |
| Vitest | 5.1.2 | `.d.ts` in `apps/api/node_modules/vitest` | https://vitest.dev |
| Playwright (`@playwright/test`, `apps/e2e` only) | 1.66.1 | `pnpm exec playwright <command> --help` in `apps/e2e`; types in `node_modules/.pnpm/playwright@1.66.1/node_modules/playwright/types/test.d.ts` | https://playwright.dev/docs/intro |
| Mailpit (test mailbox, Docker image `axllent/mailpit`) | 1.35.1 | none; used by `apps/e2e/support/mail.ts` | https://mailpit.axllent.org/docs/api-v1/ |
| oxlint | 1.99.0 | `apps/api/node_modules/oxlint/README.md` | https://oxc.rs/docs/guide/usage/linter |
| `oxlint-tsgolint` (the rules that need types, such as a forgotten `await`) | 7.1.2000 | `options.typeAware` in `apps/api/node_modules/oxlint/configuration_schema.json` | https://oxc.rs/docs/guide/usage/linter/type-aware |
| ESLint | 9.39.5 (web); 10.17.0 (`packages/eslint-config`) | — | https://eslint.org |
| Tailwind CSS | 4.3.5 | — | https://tailwindcss.com/docs |
| Base UI (`@base-ui/react`) | 1.10.0 | `apps/web/node_modules/@base-ui/react/docs/` | https://base-ui.com |
| Animate UI (`@animate-ui/react`: the `components/ui/` files, `Tilt`, the copy button) | 2.5.2 | `apps/web/node_modules/@animate-ui/react/README.md`; each primitive's props in `dist/primitives/**/index.d.ts` and its behaviour in the sibling `index.js` (the copy button: `dist/primitives/buttons/copy/`) | https://animate-ui.com/docs |
| `react-day-picker` (behind shadcn `calendar`, used by `components/date-picker.tsx`) | 10.0.3 | `apps/web/node_modules/react-day-picker/README.md`; props in `dist/esm/types/props.d.ts` | https://daypicker.dev, https://ui.shadcn.com/docs/components/base/date-picker |
| docx-preview | 0.4.1 | `apps/web/node_modules/docx-preview/README.md` (API and options), `dist/docx-preview.d.ts`, readable source `dist/docx-preview.mjs` | https://github.com/VolodymyrBaydalka/docxjs |
| shadcn | 4.21.3 | `apps/web/node_modules/shadcn/README.md` | https://ui.shadcn.com/docs |
| Hairline kernel (`@lucasmarkes/hairline` core, vendored) | skill copy, sha256 `3a19aa26…` | `apps/web/components/landing/hairline/kernel.js` (the index comment at the top lists every call); the hairline-create skill's `rules.md` and `look.md` | https://lucasmarkes.com/lab/hairline, https://www.npmjs.com/package/@lucasmarkes/hairline |
| Motion (`motion`, formerly Framer Motion) | 15.0.3 | `apps/web/node_modules/motion/README.md` (import from `motion/react`); `motion/react` re-exports `framer-motion`, so the hook types (`useScroll`, `useTransform`, `useReducedMotion`) are in `node_modules/.pnpm/framer-motion@15.0.3*/node_modules/framer-motion/dist/index.d.ts` and the scroll `offset` types in its `dist/dom.d.ts` | https://motion.dev/docs/react |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | 3.1195.0 / 3.1195.0 | `apps/api/node_modules/@aws-sdk/client-s3/README.md` and `dist-types/` (commands in `dist-types/commands/`, request shapes in `dist-types/models/models_0.d.ts`); `apps/api/node_modules/@aws-sdk/s3-request-presigner/README.md` and `dist-types/index.d.ts` | https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/ |
| Ollama `/api/embed` (Layer 3 embedder, dev model `qwen3-embedding:0.6b`; no library, plain `fetch` in `apps/api/src/embedding/ollama-embedder.ts`) | server API (no package) | `.scratch/candidate-matching/layer3-embeddings-notes.md` (measured behaviour of this model); ADR `docs/adr/0008-*.md` | https://docs.ollama.com/api/embed, https://docs.ollama.com/capabilities/embeddings |
| Cloudflare Workers AI REST API (Layer 3 embedder in production, model `@cf/qwen/qwen3-embedding-0.6b`; no library, plain `fetch` in `apps/api/src/embedding/cloudflare-embedder.ts`) | server API (no package) | ADR `docs/adr/0010-*.md` | https://developers.cloudflare.com/workers-ai/get-started/rest-api/ (request, answer, token), https://developers.cloudflare.com/workers-ai/models/qwen3-embedding-0.6b/ (with `schema-input.json` and `schema-output.json` under it), https://developers.cloudflare.com/workers-ai/platform/errors/ (codes), https://developers.cloudflare.com/workers-ai/platform/pricing/ (daily limit) |
| `file-type` | 22.4.0 | `apps/api/node_modules/file-type/readme.md`, `apps/api/node_modules/file-type/source/index.d.ts` | https://github.com/sindresorhus/file-type |
| `browser-image-compression` | 2.0.2 | `apps/web/node_modules/browser-image-compression/README.md`, `apps/web/node_modules/browser-image-compression/dist/browser-image-compression.d.ts` | https://github.com/Donaldcwl/browser-image-compression#readme |
| `unpdf` | 3.1.0 | `apps/web/node_modules/unpdf/README.md` (API and "Process Untrusted PDFs"), `dist/index.d.mts` | https://github.com/unjs/unpdf |
| `mammoth` | 1.13.1 | `apps/web/node_modules/mammoth/README.md` (`mammoth.extractRawText`, browser input `{ arrayBuffer }`), `lib/index.d.ts` | https://github.com/mwilliamson/mammoth.js |

Prisma 8 differs most from older knowledge: there is no `PrismaClient`, no `prisma generate`, and no `schema.prisma`. See the "Database" section below.
