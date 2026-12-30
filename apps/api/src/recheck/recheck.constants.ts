export const RECHECK_QUEUE = 'recheck';

/** Applications per chunk (placeholder, easy to change: spec "API", Re-check). */
export const RECHECK_CHUNK_SIZE = 50;

/**
 * How old a `pending` score row must be before Re-check scores it. A submit scores its Application
 * within seconds, before it answers (`ApplicationsService.submit`), so a row still pending after a
 * minute was abandoned: the API stopped, or the database failed. A younger one is left alone, so
 * Re-check does not race the submit.
 */
export const PENDING_STALE_MINUTES = 1;

/** One run per Job: the stable BullMQ jobId makes a second `add` while one exists a no-op. */
export const recheckJobId = (jobId: string) => `recheck-${jobId}`;
