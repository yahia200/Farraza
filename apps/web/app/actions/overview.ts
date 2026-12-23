'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionFailure } from '@/lib/action-failure';
import { apiFetch, failureFromResponse } from '@/lib/api';
import { newApplicationsPath, toNewApplicationsPage, type NewApplicationsPage } from '@/lib/dal';

/** Actions of the company overview and its lists (apps/api/src/overview). */

/** For a 404: the API answers it to anyone who is not a member. */
const NOT_A_MEMBER = "You're no longer a member of this company. Reload the page.";

export type MarkAllSeenResult = ActionFailure<never> & { ok?: boolean };

/**
 * "Mark all as seen" for the signed-in Member, calling
 * POST /api/companies/:companySlug/overview/seen-all. `refresh()` re-renders whichever page the
 * button is on in the same response (node_modules/next/dist/docs/app/api-reference/functions/refresh.md);
 * the overview is read uncached, so there is no cache to revalidate.
 */
export async function markAllApplicationsSeen(companySlug: string): Promise<MarkAllSeenResult> {
  const response = await apiFetch(`/api/companies/${encodeURIComponent(companySlug)}/overview/seen-all`, {
    method: 'POST',
  });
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

export type LoadNewApplicationsResult = ActionFailure<never> & { page?: NewApplicationsPage };

/**
 * "Load more" on the page of all New applications: the page after the row `after`. A read, so it
 * revalidates nothing (`getRecheckStatus` in actions/jobs.ts is the same kind of action).
 */
export async function loadNewApplications(companySlug: string, after: string): Promise<LoadNewApplicationsResult> {
  const response = await apiFetch(newApplicationsPath(companySlug, after));
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, [], {
      404: () => ({ formError: NOT_A_MEMBER }),
    });
  }
  return { page: toNewApplicationsPage((await response.json()) as NewApplicationsPage) };
}
