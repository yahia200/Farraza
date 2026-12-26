# Environment variables

## API

`apps/api/.env` needs `PORT`, `DATABASE_URL`, `APP_URL` (the web app's URL: CORS origin, session and CSRF `trustedOrigins`, and the base of the Google callback), `INTERNAL_API_SECRET`, the object-storage vars `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, the public logo bucket's `S3_PUBLIC_BUCKET` and `S3_PUBLIC_URL` (the address its objects are served from, locally `http://localhost:9000/<bucket>`; `https://` in production; ADR-0009), and `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (an OAuth client of type "Web application" whose redirect URI is `${APP_URL}/auth/oidc/google/callback`, on the web origin: see ADR-0003). Optional: `S3_FORCE_PATH_STYLE` (`true`/`false`), `QUEUE_DATABASE_URL` (the Postgres the background queue connects to; unset means `DATABASE_URL`. BullMQ sends a `search_path` startup option that a pooled endpoint refuses, so behind Neon's pooler it must be the direct, unpooled string; ADR-0007), `SMTP_URL` (required when `NODE_ENV=production`, where the API refuses to boot without it; in development and tests, leaving it unset prints emails to the API log) and `MAIL_FROM` (defaults to `Farraza <accounts@farraza.app>`). Also optional, and only together: `EMBEDDING_BASE_URL` (an http(s) origin, e.g. `http://localhost:11434` for local Ollama) and `EMBEDDING_MODEL` (e.g. `qwen3-embedding:0.6b`); both unset means Layer 3 (embedding match) is off and the API still boots, in production too, while setting only one stops the boot (ADR-0008). The API validates its environment at boot against `apps/api/src/config/env.schema.ts` and refuses to start with a list of what is missing or malformed; add new variables there.

## Web

`apps/web/.env.local` needs `API_URL` and the same `INTERNAL_API_SECRET` (a long random string, different per environment).

## Variables and outputs in Turborepo

Turborepo runs in strict env mode, so any variable the web build reads must also be listed in the `build.env` array in `turbo.json` (currently `API_URL`, `INTERNAL_API_SECRET`); otherwise Vercel warns and the build may not see it (docs: `node_modules/turbo/docs/crafting-your-repository/using-environment-variables.mdx`). Likewise, a build output folder other than `.next/` must be in `build.outputs` (`dist/**` covers `@repo/shared`), or a turbo cache hit restores nothing.
