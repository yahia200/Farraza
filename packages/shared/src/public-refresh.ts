/** Answers that clearly mean "nothing changed", so the cached pages are still right. */
const REFUSED_STATUSES: readonly number[] = [400, 401, 403, 404, 429];

/**
 * Whether to refresh a Job's public pages after a call to open, close or publish
 * it (finding A-43, .scratch/audit-fixes/spec.md). `status` is the API's HTTP
 * status, or `null` when no reply came back.
 *
 * Everything but a clear refusal refreshes: a lost reply, a 5xx or a 409 can hide
 * a change that did happen, and a needless refresh only costs one page read. The
 * refusals must not refresh, 404 and 429 above all: anyone can call the action
 * with another company's address, and would clear that company's cached pages.
 */
export function refreshesPublicPages(status: number | null): boolean {
  return status === null || !REFUSED_STATUSES.includes(status);
}
