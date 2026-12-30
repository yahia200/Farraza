/** Shared by scale-db.mjs, measure.mjs and units.mjs. Only ever talks to the local Postgres container. */
export { API_DIR, ROOT, container, dbUrl, prisma, psql, run } from '../../../../scripts/local-db.mjs';

export const DB = 'farraza_scale';
