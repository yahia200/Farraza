/**
 * Makes a Job or an email link older, for rules that wait for hours or days. With `fill-job.ts` it is
 * the only helper that writes to the database (spec, D11), and only to `farraza_e2e`. A test names a Job
 * or a link and an age, never SQL, and still checks the result through a page or the API.
 */
import { createHash } from 'node:crypto';
import { psql } from '../../../scripts/local-db.mjs';
import { DATABASE } from '../setup/settings.ts';
import type { Job } from './data.ts';

export interface Age {
  days?: number;
  hours?: number;
}

/**
 * As if the Job had been created and opened, and had got its last Application, this much earlier.
 * Its Applications keep their own dates.
 */
export function makeJobOlder(job: Pick<Job, 'id'>, age: Age, database = DATABASE): void {
  assertJobId(job.id);
  const earlier = `interval '${wholeHours(age)} hours'`;
  const changed = write(
    database,
    `UPDATE jobs
     SET created_at = created_at - ${earlier}, opened_at = opened_at - ${earlier}, last_application_at = last_application_at - ${earlier}
     WHERE id = '${job.id}'
     RETURNING id`,
  );
  if (!changed) throw new Error(`There is no such Job: ${job.id}`);
}

/**
 * As if this link, from an email of `support/mail.ts`, had been sent this much earlier. A password reset
 * link lasts an hour and a verification link 24 hours. Its expiry is stored with it when it is sent
 * (`email_tokens.expires_at`), under the SHA-256 of its token.
 */
export function makeEmailLinkOlder(link: string, age: Age, database = DATABASE): void {
  const token = new URL(link).searchParams.get('token') ?? '';
  if (!/^[\w-]{43}$/.test(token)) throw new Error(`Refused: there is no token in "${link}".`);
  const id = createHash('sha256').update(token).digest('base64url');
  const earlier = `interval '${wholeHours(age)} hours'`;
  const changed = write(
    database,
    `UPDATE email_tokens SET created_at = created_at - ${earlier}, expires_at = expires_at - ${earlier} WHERE id = '${id}' RETURNING id`,
  );
  if (!changed) throw new Error(`This link is no longer in the database: ${link}`);
}

/** Before an id goes into a statement. */
export function assertJobId(id: string): void {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new Error(`Refused: "${id}" is not a Job id.`);
}

/** Every change a helper makes goes through here. Returns what the statement returns. */
export function write(database: string, sql: string): string {
  // Stricter than `assertE2eName`: the other E2E databases are not for tests to change.
  if (database !== 'farraza_e2e') throw new Error(`Refused: the helpers only change farraza_e2e, not "${database}".`);
  return psql(database, sql);
}

function wholeHours({ days = 0, hours = 0 }: Age): number {
  const total = days * 24 + hours;
  if (typeof days !== 'number' || typeof hours !== 'number' || !Number.isInteger(total) || total <= 0) {
    throw new Error(`Refused: an age is a number of whole hours above 0, not ${JSON.stringify({ days, hours })}.`);
  }
  return total;
}
