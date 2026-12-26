/**
 * Makes a Job older, for rules that wait for days. It is the one helper that writes to the database
 * (spec, D11), and only to `farraza_e2e`. A test names a Job and an age, never SQL, and still checks
 * the result through a page or the API.
 */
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
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(job.id)) throw new Error(`Refused: "${job.id}" is not a Job id.`);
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

/** Every change of an age goes through here. Returns what the statement returns. */
function write(database: string, sql: string): string {
  // Stricter than `assertE2eName`: the other E2E databases are not for tests to change.
  if (database !== 'farraza_e2e') throw new Error(`Refused: this helper only changes farraza_e2e, not "${database}".`);
  return psql(database, sql);
}

function wholeHours({ days = 0, hours = 0 }: Age): number {
  const total = days * 24 + hours;
  if (typeof days !== 'number' || typeof hours !== 'number' || !Number.isInteger(total) || total <= 0) {
    throw new Error(`Refused: an age is a number of whole hours above 0, not ${JSON.stringify({ days, hours })}.`);
  }
  return total;
}
