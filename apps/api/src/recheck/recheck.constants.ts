/** Nothing is queued on it any more: only the health check and `QueueStartup` still use it. */
export const RECHECK_QUEUE = 'recheck';

/**
 * After this long, one Re-check request starts no new Application. Next.js runs a browser's Server
 * Actions one at a time (apps/web/node_modules/next/dist/docs/app/guides/server-actions.md, "Sequential
 * dispatch on the client"), so a longer one would hold up a Save on the same page.
 */
export const RECHECK_BATCH_MS = 2_000;

/** Applications read at a time, with their CV text. Few, because a batch that scores gets through few. */
export const RECHECK_CHUNK_SIZE = 10;

/**
 * How old a `pending` score row must be before Re-check scores it. A submit scores its Application
 * within seconds, before it answers (`ApplicationsService.submit`), so a row still pending after a
 * minute was abandoned: the API stopped, or the database failed. A younger one is left alone, so
 * Re-check does not race the submit.
 */
export const PENDING_STALE_MINUTES = 1;
