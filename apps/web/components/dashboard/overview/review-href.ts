import type { AddressedCandidate } from '@repo/shared';

/** A company's overview. */
export function overviewHref(companySlug: string) {
  return `/dashboard/${companySlug}`;
}

/**
 * The overview with someone's sheet over it. The Job is in the address too, because the API reads an
 * Application under its Job, and so is the list, so that a reload goes on with the same one.
 */
export function reviewHref(companySlug: string, { id, jobSlug, list }: AddressedCandidate) {
  const query = new URLSearchParams({ candidate: id, job: jobSlug, ...(list === 'rating' && { list }) });
  return `${overviewHref(companySlug)}?${query}`;
}

/** Who an address opens, null for no one. Takes the page's `searchParams` or the browser's. */
export function addressedCandidate({
  candidate,
  job,
  list,
}: Partial<Record<'candidate' | 'job' | 'list', unknown>>): AddressedCandidate | null {
  return typeof candidate === 'string' && typeof job === 'string' && candidate && job
    ? { id: candidate, jobSlug: job, list: list === 'rating' ? 'rating' : 'new' }
    : null;
}
