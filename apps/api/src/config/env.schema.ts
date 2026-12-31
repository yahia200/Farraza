import { z } from 'zod';

/*
 * An http(s) URL. Plain `z.url()` accepts any scheme, so `localhost:3000`
 * (no `http://`) passes as scheme "localhost:". `z.httpUrl()` also requires a
 * dotted hostname, which rejects `localhost` and IP addresses used in dev.
 * Docs: `url`/`httpUrl` in node_modules/zod/v4/classic/schemas.d.ts, and the
 * `protocol` option on `$ZodURLDef` in node_modules/zod/v4/core/schemas.d.ts.
 */
const httpUrl = () => z.url({ protocol: /^https?$/ });

/*
 * The providers that need each embedding variable. For any other provider, and
 * without one, the variable has to be unset.
 */
const EMBEDDING_RULES: [
  'EMBEDDING_MODEL' | 'EMBEDDING_BASE_URL' | 'CLOUDFLARE_ACCOUNT_ID' | 'CLOUDFLARE_API_TOKEN',
  ('ollama' | 'cloudflare')[],
][] = [
  ['EMBEDDING_MODEL', ['ollama', 'cloudflare']],
  ['EMBEDDING_BASE_URL', ['ollama']],
  ['CLOUDFLARE_ACCOUNT_ID', ['cloudflare']],
  ['CLOUDFLARE_API_TOKEN', ['cloudflare']],
];

/*
 * Boot-time validation of the API's environment (docs/environment.md).
 * Wired into `ConfigModule.forRoot({ validate })` in app.module.ts, so a
 * missing or malformed variable stops the app at startup, not at first use.
 *
 * `@nestjs/config` passes the whole `process.env` here, so this is a plain
 * (non-strict) object: it validates the keys it names and leaves every other
 * variable (PATH, NODE_ENV, ...) untouched. Docs: @nestjs/config .d.ts in
 * apps/api/node_modules/@nestjs/config, and docs/nestjs/auth.md (config hint).
 */
export const envSchema = z.object({
  PORT: z.coerce.number().int().positive(),
  DATABASE_URL: z.string().min(1),
  // The web app's origin: CORS origin and the session's trusted origin.
  APP_URL: httpUrl(),
  // Shared with the web app so the API trusts its forwarded client address.
  INTERNAL_API_SECRET: z.string().min(16),

  // Object storage (RustFS in dev, S3-compatible in prod).
  S3_BUCKET: z.string().min(1),
  S3_ENDPOINT: httpUrl(),
  S3_REGION: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).optional(),
  // The public bucket holding uploaded company logos (ADR-0009), on the same
  // endpoint and credentials, and the address anyone reads it from. The address
  // is never stored, so moving the logos only means changing these.
  S3_PUBLIC_BUCKET: z.string().min(1),
  S3_PUBLIC_URL: httpUrl(),

  // Google OAuth client (type "Web application"). See
  // docs/adr/0003-oidc-through-the-web-app.md for why the callback is
  // registered on the web origin.
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),

  // Read only for the production rules below.
  NODE_ENV: z.string().optional(),

  // Mail: SMTP_URL sends real email; without it, LogMailTransport prints to
  // the log (development and tests only: required in production, below).
  // MAIL_FROM is the envelope sender.
  SMTP_URL: z.url().optional(),
  MAIL_FROM: z.string().min(1).default('Farraza <accounts@farraza.app>'),

  // How many Companies may exist during the Beta; every existing one counts, and
  // 0 lets nobody create one. Unset means no limit (development and tests only:
  // required in production, below). Digits only, because `z.coerce.number()`
  // reads an empty `MAX_COMPANIES=` line as 0. Docs: `pipe` and `int` in
  // node_modules/zod/v4/classic/schemas.d.ts.
  MAX_COMPANIES: z
    .string()
    .regex(/^\d+$/, 'must be a whole number, 0 or more')
    .transform(Number)
    .pipe(z.int())
    .optional(),

  // Embedding service for Layer 3 (candidate matching; ADR-0008, ADR-0010). No
  // provider means Layer 3 is off: nothing is scored or shown, and the API still
  // boots, production included. EMBEDDING_RULES below refuses an incomplete set,
  // which would otherwise turn the layer off without anyone noticing.
  EMBEDDING_PROVIDER: z.enum(['ollama', 'cloudflare']).optional(),
  EMBEDDING_MODEL: z.string().trim().min(1).optional(),
  EMBEDDING_BASE_URL: httpUrl().optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().trim().min(1).optional(),
  // Sent as an HTTP header, where a line break is invalid (and `fetch` would put
  // the whole value in its error message).
  CLOUDFLARE_API_TOKEN: z.string().trim().min(1).regex(/^\S*$/, 'must not contain spaces or line breaks').optional(),
})
  // One issue per wrong variable, so the boot error names each. Docs: `superRefine`
  // in node_modules/zod/v4/classic/schemas.d.ts, `$RefinementCtx.addIssue` in
  // node_modules/zod/v4/core/api.d.ts.
  .superRefine((env, ctx) => {
    const provider = env.EMBEDDING_PROVIDER;
    for (const [name, providers] of EMBEDDING_RULES) {
      const isSet = env[name] !== undefined;
      const isNeeded = provider !== undefined && providers.includes(provider);
      if (isSet === isNeeded) continue;
      let message = `${name} is required when EMBEDDING_PROVIDER is "${provider}"`;
      if (isSet) {
        message = provider
          ? `${name} must not be set when EMBEDDING_PROVIDER is "${provider}"`
          : `${name} is set but EMBEDDING_PROVIDER is not: set it to "ollama" or "cloudflare", or unset both`;
      }
      ctx.addIssue({ code: 'custom', path: [name], message });
    }
  })
  // In production a missing SMTP_URL would silently log verification and reset
  // links instead of sending them. `refine` with `path` reports the issue on
  // SMTP_URL. Docs: `refine` in node_modules/zod/v4/classic/schemas.d.ts,
  // `$ZodCustomParams` (`path`) in node_modules/zod/v4/core/api.d.ts.
  .refine((env) => env.NODE_ENV !== 'production' || env.SMTP_URL !== undefined, {
    path: ['SMTP_URL'],
    message: 'SMTP_URL is required when NODE_ENV is "production" (without it, email is only logged)',
  })
  // Without it the Beta would have no limit, and nobody would notice.
  .refine((env) => env.NODE_ENV !== 'production' || env.MAX_COMPANIES !== undefined, {
    path: ['MAX_COMPANIES'],
    message: 'MAX_COMPANIES is required when NODE_ENV is "production" (without it, any number of companies can be created)',
  })
  // Logos show on the https:// public pages, where an http:// image is mixed content.
  .refine((env) => env.NODE_ENV !== 'production' || env.S3_PUBLIC_URL.startsWith('https://'), {
    path: ['S3_PUBLIC_URL'],
    message: 'S3_PUBLIC_URL must start with https:// when NODE_ENV is "production"',
  });

/** Throws a readable list of problems, so boot fails fast and legibly. */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  // Keep every other process.env key; override only the ones we coerced/defaulted.
  return { ...config, ...parsed.data };
}
