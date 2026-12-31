# Environment variables

## API

`apps/api/.env` needs `PORT`, `DATABASE_URL`, `APP_URL` (the web app's URL: CORS origin, session and CSRF `trustedOrigins`, and the base of the Google callback), `INTERNAL_API_SECRET`, the object-storage vars `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, the public logo bucket's `S3_PUBLIC_BUCKET` and `S3_PUBLIC_URL` (the address its objects are served from, locally `http://localhost:9000/<bucket>`; `https://` in production; ADR-0009), and `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (an OAuth client of type "Web application" whose redirect URI is `${APP_URL}/auth/oidc/google/callback`, on the web origin: see ADR-0003). Optional: `S3_FORCE_PATH_STYLE` (`true`/`false`), `SMTP_URL` (required when `NODE_ENV=production`, where the API refuses to boot without it; in development and tests, leaving it unset prints emails to the API log) and `MAIL_FROM` (defaults to `Farraza <accounts@farraza.app>`). `MAX_COMPANIES` is how many companies may exist during the Beta: see "The number of companies" below. The embedding variables are optional too, as a set: see "Embedding service" below. The API validates its environment at boot against `apps/api/src/config/env.schema.ts` and refuses to start with a list of what is missing or malformed; add new variables there.

### The number of companies (the Beta)

`MAX_COMPANIES` is a whole number, 0 or more. Every existing company counts, and once that many exist nobody new can create one ("The beta is full"); at 0 nobody can. Being added to a company always works, and so does creating one for someone let in from the Waiting list. Once the Beta is full, let people in instead of raising the number, which newcomers could use up: `docs/deploy.md`, "Letting people in from the Waiting list". It is required when `NODE_ENV=production`: the API refuses to boot without it, and so do its commands (`reembed`, `let-in`). In development and tests, leaving it unset means no limit. To look at the full Beta, start the local API with `MAX_COMPANIES=0`. An empty value (`MAX_COMPANIES=`) is refused, not read as 0.

### Embedding service (Layer 3)

`EMBEDDING_PROVIDER` chooses who makes the vectors of embedding match. Unset means Layer 3 is off, in production too.

| Variable | `ollama` (development) | `cloudflare` (production) |
| --- | --- | --- |
| `EMBEDDING_MODEL` | Required, e.g. `qwen3-embedding:0.6b` | Required: `@cf/qwen/qwen3-embedding-0.6b` |
| `EMBEDDING_BASE_URL` | Required, an http(s) origin, e.g. `http://localhost:11434` | Must be unset: the address is built from the account id |
| `CLOUDFLARE_ACCOUNT_ID` | Must be unset | Required |
| `CLOUDFLARE_API_TOKEN` | Must be unset | Required, a secret. Needs the permissions Workers AI Read and Edit |

A missing variable, one of the other provider, or any of them without `EMBEDDING_PROVIDER` stops the boot with a message that names it. Reasons: ADR-0008 and ADR-0010. Token and account id: https://developers.cloudflare.com/workers-ai/get-started/rest-api/.

## Web

`apps/web/.env.local` needs `API_URL` and the same `INTERNAL_API_SECRET` (a long random string, different per environment), and `CONTACT_EMAIL`, the address people write to, e.g. `beta@example.com`: "Send feedback" in the dashboard uses it, and "Add company" and `/onboarding` show it when the Beta is full. All three are required: without `CONTACT_EMAIL` the build, every dashboard page and `/onboarding` fail with a message that names it. The address is public, and it is part of the prerendered pages, so a new one needs a new build (`apps/web/node_modules/next/dist/docs/app/guides/environment-variables.md`, "Runtime Environment Variables").

## Variables and outputs in Turborepo

Turborepo runs in strict env mode, so any variable the web build reads must also be listed in the `build.env` array in `turbo.json` (currently `API_URL`, `INTERNAL_API_SECRET`, `CONTACT_EMAIL`); otherwise Vercel warns and the build may not see it (docs: `node_modules/turbo/docs/crafting-your-repository/using-environment-variables.mdx`). Likewise, a build output folder other than `.next/` must be in `build.outputs` (`dist/**` covers `@repo/shared`), or a turbo cache hit restores nothing.
