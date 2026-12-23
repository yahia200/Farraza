'use client';

import Link from 'next/link';
import { candidatesHref } from '@/components/dashboard/candidates/candidates-href';
import { LINK } from '@/components/dashboard/overview/list-classes';
import type { OverviewApplication } from '@/lib/dal';

/** The candidate's name, linking to their sheet under the Application's Job. */
export function ApplicationLink({
  companySlug,
  application,
}: {
  companySlug: string;
  application: OverviewApplication;
}) {
  return (
    <Link
      href={candidatesHref(`/dashboard/${companySlug}/jobs/${application.job.slug}/candidates`, {
        view: 'table',
        application: application.id,
      })}
      className={`${LINK} font-medium`}
    >
      {application.candidate.name}
    </Link>
  );
}
