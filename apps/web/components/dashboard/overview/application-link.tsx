'use client';

import Link from 'next/link';
import type { ReviewList } from '@repo/shared';
import { LINK } from '@/components/dashboard/overview/list-classes';
import { reviewHref } from '@/components/dashboard/overview/review-href';
import type { OverviewApplication } from '@/lib/dal';

/** The candidate's name, linking to their sheet over the overview. */
export function ApplicationLink({
  companySlug,
  application,
  list,
}: {
  companySlug: string;
  application: OverviewApplication;
  /** The list this link is in, which Previous and Next then walk through. */
  list: ReviewList;
}) {
  return (
    <Link
      href={reviewHref(companySlug, { id: application.id, jobSlug: application.job.slug, list })}
      // The overview stays where it is behind the sheet.
      scroll={false}
      className={`${LINK} font-medium`}
    >
      {application.candidate.name}
    </Link>
  );
}
