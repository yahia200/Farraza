/** The two 4xx that can hide a change that did happen: an earlier try that worked, and a timeout. */
const UNCLEAR_REFUSALS: readonly number[] = [409, 408];

/**
 * Whether to refresh the public pages after a call that changes what they show: open,
 * close, publish or edit a Job (findings A-43 and A-59, .scratch/api-audit/ledger.md), or
 * save the Company's settings or logo. `status` is the API's HTTP status, or `null` when
 * no reply came back.
 *
 * Everything but a clear refusal refreshes: a lost reply, a 5xx or a 409 can hide
 * a change that did happen, and a needless refresh only costs one page read. Every
 * other 4xx is a clear refusal, because no API route answers one after it saved
 * something. A refusal must not refresh: anyone can call the action with another
 * company's address, and would clear that company's cached pages.
 */
export function refreshesPublicPages(status: number | null): boolean {
  if (status === null) return true;
  const refused = status >= 400 && status < 500 && !UNCLEAR_REFUSALS.includes(status);
  return !refused;
}
