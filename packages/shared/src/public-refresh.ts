/** Answers that clearly mean "nothing changed", so the cached pages are still right. */
const REFUSED_STATUSES: readonly number[] = [400, 401, 403, 404, 413, 429];

/**
 * Whether to refresh the public pages after a call that changes what they show: open,
 * close, publish or edit a Job (findings A-43 and A-59, .scratch/api-audit/ledger.md), or
 * save the Company's settings or logo. `status` is the API's HTTP status, or `null` when
 * no reply came back.
 *
 * Everything but a clear refusal refreshes: a lost reply, a 5xx or a 409 can hide
 * a change that did happen, and a needless refresh only costs one page read. The
 * refusals must not refresh, 404 and 429 above all: anyone can call the action
 * with another company's address, and would clear that company's cached pages.
 */
export function refreshesPublicPages(status: number | null): boolean {
  return status === null || !REFUSED_STATUSES.includes(status);
}
