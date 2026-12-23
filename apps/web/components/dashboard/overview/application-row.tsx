'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { candidatesHref } from '@/components/dashboard/candidates/candidates-href';
import { APPLICATION_ROW, LINK, ROW_HOVER } from '@/components/dashboard/overview/list-classes';
import { LocalDateTime } from '@/components/local-time';
import type { OverviewApplication } from '@/lib/dal';

/**
 * One Application in an overview list, for a list inside an `AnimatePresence`: the name (to the
 * candidate's sheet), the Job's title and when it was submitted.
 */
export function ApplicationRow({
  companySlug,
  application,
  beside,
}: {
  companySlug: string;
  application: OverviewApplication;
  /** What sits beside the name link, never inside it. A list that passes it gets a wrapping line for the two. */
  beside?: ReactNode;
}) {
  const name = (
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
  return (
    <Fade asChild>
      <li className={`${APPLICATION_ROW} ${ROW_HOVER}`}>
        <div className="min-w-0 wrap-anywhere">
          {beside === undefined ? (
            name
          ) : (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {name}
              {beside}
            </div>
          )}
          <p className="text-muted-foreground">{application.job.title}</p>
        </div>
        <span className="shrink-0 text-muted-foreground">
          <LocalDateTime iso={application.submittedAt} />
        </span>
      </li>
    </Fade>
  );
}
