/**
 * The feedback that a User sent. No route and no page shows it, so this reads the database, and only
 * `farraza_e2e`. A test names a person, never SQL.
 */
import { psql } from '../../../scripts/local-db.mjs';
import { DATABASE } from '../setup/settings.ts';
import type { Person } from './data.ts';

export interface StoredFeedback {
  message: string;
  page: string | null;
}

/** Oldest first. */
export function feedbackFrom(person: Pick<Person, 'id'>): StoredFeedback[] {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(person.id)) throw new Error(`Refused: "${person.id}" is not a User id.`);
  const rows = psql(
    DATABASE,
    `SELECT coalesce(json_agg(json_build_object('message', message, 'page', page) ORDER BY created_at), '[]') FROM feedback WHERE user_id = '${person.id}'`,
  );
  return JSON.parse(rows) as StoredFeedback[];
}
