/**
 * Which Requirements versions of a Job have stored vectors. No route and no page shows them, so this is
 * the one helper that reads the database, and only `farraza_e2e`. A test names a Job, never SQL.
 */
import { psql } from '../../../scripts/local-db.mjs';
import { DATABASE } from '../setup/settings.ts';
import type { Job } from './data.ts';

/** The versions, lowest first. A Job's vectors are stored by the first scoring against a version. */
export function versionsWithVectors(job: Pick<Job, 'id'>): number[] {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(job.id)) throw new Error(`Refused: "${job.id}" is not a Job id.`);
  const rows = psql(DATABASE, `SELECT DISTINCT version FROM requirement_embeddings WHERE job_id = '${job.id}' ORDER BY version`);
  return rows === '' ? [] : rows.split(/\r?\n/).map(Number);
}
