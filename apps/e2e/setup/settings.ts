/**
 * Addresses, names and secrets of the E2E setup (.scratch/e2e-tests/spec.md, "Setup"). The secrets
 * are invented and only work here. Tests and helpers read them from this file, never from an .env file.
 */
import { dbUrl } from '../../../scripts/local-db.mjs';
import { assertE2eName, assertLocalhost } from './guard.ts';

export const WEB_URL = 'http://localhost:3100';
export const API_URL = 'http://localhost:3101';
/** Between the web app and the API, so that a test can break their calls: fault-proxy.ts. */
export const PROXY_URL = 'http://localhost:3102';
export const EMBEDDER_URL = 'http://localhost:3103';
/**
 * A second API on the same database, for which the Beta is full. Only tests call it: the web app uses
 * the main one. Not on 3104, where another project's dev server was running on the owner's computer.
 */
export const FULL_API_URL = 'http://localhost:3111';
/** What the web app calls. */
export const WEB_API_URL = PROXY_URL;

export const DATABASE = 'farraza_e2e';

/** RustFS, with the local credentials in docker-compose.yml. */
export const STORAGE = {
  endpoint: 'http://localhost:9000',
  region: 'us-east-1',
  accessKey: 'farraza-dev',
  secretKey: 'farraza-dev-secret',
  bucket: 'farraza-e2e-bucket',
  publicBucket: 'farraza-e2e-public-bucket',
};
/** Production mode demands https, so this one is invented: nothing answers there. */
export const LOGO_URL = 'https://logos.farraza-e2e.test';

export const SMTP_URL = 'smtp://localhost:1025';
export const MAILPIT_URL = 'http://localhost:8025';

/** With it, an API call may name its own visitor address in `x-client-ip`. */
export const INTERNAL_API_SECRET = 'e2e-only-internal-secret';

/**
 * Every variable of apps/api/src/config/env.schema.ts, the optional ones too, except the Cloudflare ones:
 * the API refuses those beside the provider `ollama`, whose format the stand-in speaks. A required one that is left
 * out stops the API, but an optional one quietly changes the setup: without `EMBEDDING_PROVIDER`,
 * Layer 3 is off.
 */
export const apiEnv: Record<string, string> = {
  NODE_ENV: 'production',
  PORT: new URL(API_URL).port,
  DATABASE_URL: dbUrl(DATABASE),
  APP_URL: WEB_URL,
  INTERNAL_API_SECRET,
  S3_BUCKET: STORAGE.bucket,
  S3_ENDPOINT: STORAGE.endpoint,
  S3_REGION: STORAGE.region,
  S3_ACCESS_KEY: STORAGE.accessKey,
  S3_SECRET_KEY: STORAGE.secretKey,
  S3_FORCE_PATH_STYLE: 'true',
  S3_PUBLIC_BUCKET: STORAGE.publicBucket,
  S3_PUBLIC_URL: LOGO_URL,
  GOOGLE_CLIENT_ID: 'e2e',
  GOOGLE_CLIENT_SECRET: 'e2e',
  SMTP_URL,
  MAIL_FROM: 'Farraza E2E <accounts@farraza-e2e.test>',
  EMBEDDING_PROVIDER: 'ollama',
  EMBEDDING_BASE_URL: EMBEDDER_URL,
  EMBEDDING_MODEL: 'e2e-embedder',
  // Never reached, so that no test is refused a Company because of the others. A full Beta: fullApiEnv.
  MAX_COMPANIES: '1000000',
};

/** The second API, and any command a test runs as if the Beta were full. */
export const fullApiEnv: Record<string, string> = { ...apiEnv, PORT: new URL(FULL_API_URL).port, MAX_COMPANIES: '0' };

/** Invented: nobody reads it. */
export const CONTACT_EMAIL = 'beta@example.com';

export const webEnv: Record<string, string> = { API_URL: WEB_API_URL, INTERNAL_API_SECRET, CONTACT_EMAIL };

export function assertSettingsAreSafe(): void {
  for (const name of [DATABASE, STORAGE.bucket, STORAGE.publicBucket]) assertE2eName(name);
  const addresses = [
    WEB_URL, API_URL, PROXY_URL, WEB_API_URL, EMBEDDER_URL, FULL_API_URL, MAILPIT_URL, SMTP_URL, STORAGE.endpoint,
    apiEnv.DATABASE_URL!, fullApiEnv.DATABASE_URL!,
  ];
  for (const address of addresses) assertLocalhost(address);
}
