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
 * How old a `pending` score row must be before Re-check scores it (placeholder). Submit-time
 * scoring (`MatchScoringQueue`) keeps its row `pending` for up to five tries over about 2.5 minutes,
 * plus up to a minute per try for a slow embedder, so a row still pending after 15 minutes was
 * abandoned (the worker's last attempt failed with a database error, or the API restarted and
 * lost the job). Younger rows are left alone so Re-check does not race a job that is still working.
 */
export const PENDING_STALE_MINUTES = 15;
