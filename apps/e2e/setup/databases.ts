import { dbUrl, prisma, psql } from '../../../scripts/local-db.mjs';
import { assertE2eName } from './guard.ts';

export function recreateEmptyDatabase(name: string): void {
  assertE2eName(name);
  psql('postgres', `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  psql('postgres', `CREATE DATABASE ${name}`);
}

/** The schema of this checkout's contract, on an empty database. */
export function applyContract(name: string): void {
  assertE2eName(name);
  // --no-advance-ref: a throwaway database must not move the refs in apps/api/migrations.
  prisma(['db', 'update', '--db', dbUrl(name), '--no-advance-ref', '--yes']);
}
