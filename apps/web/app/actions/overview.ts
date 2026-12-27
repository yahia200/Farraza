'use server';

import type { CandidateRef } from '@repo/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionFailure } from '@/lib/action-failure';
import { apiFetch, applicationPath, failureFromResponse } from '@/lib/api';
import {
  toNewApplications,
  toOverviewApplications,
  type NewApplication,
  type OverviewApplications,
} from '@/lib/dal';

/** Actions of the company overview and its lists (apps/api/src/overview). */

/** For a 404: the API answers it to anyone who is not a member. */
const NOT_A_MEMBER = "You're no longer a member of this company. Reload the page.";

const overviewPath = (companySlug: string) => `/api/companies/${encodeURIComponent(companySlug)}/overview`;

export type MarkAllSeenResult = ActionFailure<never> & { ok?: boolean };

/**
 * "Mark all as seen" for the signed-in Member, calling
 * POST /api/companies/:companySlug/overview/seen-all. `refresh()` re-renders whichever page the
 * button is on in the same response (node_modules/next/dist/docs/app/api-reference/functions/refresh.md);
 * the overview is read uncached, so there is no cache to revalidate.
 */
export async function markAllApplicationsSeen(companySlug: string): Promise<MarkAllSeenResult> {
  const response = await apiFetch(`${overviewPath(companySlug)}/seen-all`, { method: 'POST' });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, [], {
      404: () => ({ formError: NOT_A_MEMBER }),
    });
  }

  refresh();
  return { ok: true };
}

// --- Reviewing the applications in the sheet over the overview ---
// These revalidate nothing: the lists are state in the browser, which takes what they return, so the
// overview is not read again. Each also marks people as seen, because the browser sends its actions
// one at a time (node_modules/next/dist/docs/app/getting-started/mutating-data.md, "Good to know").

interface MarkedAsSeen {
  /** The ids the API could not mark, to send again with the next call. */
  unmarked: string[];
}

/** Marks each of them for the signed-in Member, and returns those it could not mark. */
async function markSeen(companySlug: string, seen: CandidateRef[]): Promise<string[]> {
  const failed = await Promise.all(
    seen.map(async ({ id, jobSlug }) => {
      const response = await apiFetch(`${applicationPath(companySlug, jobSlug, id)}/seen`, { method: 'POST' });
      // 404: no such Application any more, so there is nothing left to mark.
      return response.ok || response.status === 404 ? [] : [id];
    }),
  );
  return failed.flat();
}

/** An answer of the overview's API, or what to tell the Member. */
async function readOrFail<T>(response: Response): Promise<{ body: T } | ActionFailure<never>> {
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, [], {
      404: () => ({ formError: NOT_A_MEMBER }),
    });
  }
  return { body: (await response.json()) as T };
}

export type OpenApplicationResult = ActionFailure<never> & MarkedAsSeen & { items?: NewApplication[] };

/**
 * Someone was opened: marks them as seen and reads the `limit` rows after the row `after`, which
 * take their place (GET .../overview/new-applications). No `next`: nobody can follow.
 */
export async function openApplication(
  companySlug: string,
  seen: CandidateRef[],
  next?: { after: string; limit: number },
): Promise<OpenApplicationResult> {
  const [unmarked, read] = await Promise.all([
    markSeen(companySlug, seen),
    next &&
      apiFetch(
        `${overviewPath(companySlug)}/new-applications?${new URLSearchParams({ after: next.after, limit: String(next.limit) })}`,
      ).then((response) => readOrFail<{ items: NewApplication[] }>(response)),
  ]);
  if (!read) return { unmarked };
  return 'body' in read ? { unmarked, items: toNewApplications(read.body) } : { unmarked, ...read };
}

export type ReloadApplicationsResult = ActionFailure<never> & MarkedAsSeen & { applications?: OverviewApplications };

/** Reads the two application lists again, without the rest of the overview (GET .../overview/applications). */
export async function reloadApplications(
  companySlug: string,
  seen: CandidateRef[],
): Promise<ReloadApplicationsResult> {
  const unmarked = await markSeen(companySlug, seen);
  const read = await readOrFail<OverviewApplications>(await apiFetch(`${overviewPath(companySlug)}/applications`));
  return 'body' in read ? { unmarked, applications: toOverviewApplications(read.body) } : { unmarked, ...read };
}

export type FinishReviewResult = ActionFailure<never> & MarkedAsSeen & { items?: NewApplication[] };

/**
 * The end of a review whose newest person is `newestId` (POST .../overview/finish-review): returns
 * who applied meanwhile, or no one, and then the API counts everyone up to `newestId` as seen.
 */
export async function finishReview(
  companySlug: string,
  seen: CandidateRef[],
  newestId: string,
): Promise<FinishReviewResult> {
  const unmarked = await markSeen(companySlug, seen);
  const read = await readOrFail<{ items: NewApplication[] }>(
    await apiFetch(`${overviewPath(companySlug)}/finish-review`, {
      method: 'POST',
      body: JSON.stringify({ newestId }),
    }),
  );
  return 'body' in read ? { unmarked, items: toNewApplications(read.body) } : { unmarked, ...read };
}
