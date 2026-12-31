/**
 * Gives a Job many Applications at once, for the Application limit: sending 100 through the API takes
 * too long. With `ageing.ts` it is the only helper that writes to the database, and only to `farraza_e2e`.
 * A test names a Job and a number, never SQL, and sends the Applications that it is about itself.
 *
 *   fillJob(job, 99);
 *   ... // the next Application is the last one
 */
import { DATABASE } from '../setup/settings.ts';
import { assertJobId, write } from './ageing.ts';
import type { Job } from './data.ts';

/** More would only make a test slow. */
const MOST = 200;

/**
 * Adds Applications without answers or a CV, in the first Stage, until the Job holds `total`. It must be
 * open. The web app is not told, so a cached page of the Job stays as it is.
 */
export function fillJob(job: Pick<Job, 'id'>, total: number, database = DATABASE): void {
  assertJobId(job.id);
  if (!Number.isInteger(total) || total < 1 || total > MOST) throw new Error(`Refused: a Job is filled up to a whole number from 1 to ${MOST}, not ${total}.`);
  const held = write(
    database,
    `WITH job AS (
       SELECT j.id, j.company_id,
         (SELECT id FROM stages WHERE job_id = j.id AND kind = 'normal' ORDER BY position LIMIT 1) AS stage_id,
         (SELECT id FROM form_versions WHERE job_id = j.id AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1) AS form_id,
         (SELECT count(*) FROM applications WHERE job_id = j.id) AS held
       FROM jobs j WHERE j.id = '${job.id}' AND j.status = 'open'
     ),
     person AS (
       SELECT gen_random_uuid() AS id, 'filled-' || n || '-${job.id}@example.test' AS email, 'Filled ' || n AS name, '+2011' || lpad(n::text, 8, '0') AS phone
       FROM job, generate_series(job.held + 1, ${total}) AS n
     ),
     candidate AS (
       INSERT INTO candidates (id, company_id, email, name, phone, updated_at)
       SELECT person.id, job.company_id, email, name, phone, now() FROM person, job
       RETURNING id
     ),
     application AS (
       INSERT INTO applications (company_id, job_id, candidate_id, email, phone, form_version_id, stage_id, updated_at)
       SELECT job.company_id, job.id, person.id, email, phone, job.form_id, job.stage_id, now()
       FROM job, person JOIN candidate USING (id)
       RETURNING id, company_id, stage_id
     ),
     event AS (
       INSERT INTO application_events (company_id, application_id, type, to_stage_id, data)
       SELECT company_id, id, 'applied', stage_id, '{"source": null}' FROM application
     ),
     dated AS (UPDATE jobs SET last_application_at = now() WHERE id IN (SELECT id FROM job))
     SELECT job.held + (SELECT count(*) FROM application) FROM job`,
  );
  if (held === '') throw new Error(`There is no such open Job: ${job.id}`);
  if (Number(held) !== total) throw new Error(`The Job holds ${held} Applications already, more than ${total}.`);
}
