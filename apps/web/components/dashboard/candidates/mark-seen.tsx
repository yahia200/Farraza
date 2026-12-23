'use client';

import { startTransition, useEffect } from 'react';
import { markApplicationSeen } from '@/app/actions/applications';

/**
 * Tells the API, once the Application is on screen, that this Member has seen it, so it leaves
 * their New applications on the company overview. An Effect, because Effects run only for what the
 * browser actually shows: loading or prefetching the sheet's data marks nothing. Calling a Server
 * Action from an Effect: `node_modules/next/dist/docs/app/getting-started/mutating-data.md`,
 * "useEffect". Running it twice is harmless.
 */
export function MarkSeen({
  companySlug,
  jobSlug,
  applicationId,
}: {
  companySlug: string;
  jobSlug: string;
  applicationId: string;
}) {
  useEffect(() => {
    startTransition(async () => {
      // A miss only leaves it on the new list, so there is nothing to tell the Member, and a
      // network failure must not replace the sheet with an error.
      await markApplicationSeen(companySlug, jobSlug, applicationId).catch(() => {});
    });
  }, [companySlug, jobSlug, applicationId]);

  return null;
}
