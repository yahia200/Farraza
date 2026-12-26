/**
 * Rebuilds the audit database `farraza_scale` on the local Postgres container, from this checkout's
 * contract (about 20 seconds). It drops only that database. Usage: node scale-db.mjs
 */
import { readFileSync } from 'node:fs';
import { DB, dbUrl, prisma, psql } from './lib.mjs';

psql('postgres', `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
psql('postgres', `CREATE DATABASE ${DB}`);
// --no-advance-ref: a scratch database must not move the refs in apps/api/migrations.
await prisma(['db', 'update', '--db', dbUrl(DB), '--no-advance-ref', '--yes']);
const [applications, company1, events, size] = psql(DB, readFileSync(new URL('./scale.sql', import.meta.url), 'utf8')).split('|');
console.log(`${DB} is ready: ${applications} Applications (${company1} in company-1), ${events} events, ${size}.`);
