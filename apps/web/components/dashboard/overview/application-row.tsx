'use client';

import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { ApplicationLink } from '@/components/dashboard/overview/application-link';
import { APPLICATION_ROW, ROW_HOVER } from '@/components/dashboard/overview/list-classes';
import { LocalDateTime } from '@/components/local-time';
import { RowHeight } from '@/components/row-height';
import type { OverviewApplication } from '@/lib/dal';

/**
 * One Application under Waiting for your rating, for a list inside an `AnimatePresence`: the name (to the
 * candidate's sheet), the Job's title and when it was submitted. It opens and closes with `RowHeight`.
 */
export function ApplicationRow({
  companySlug,
  application,
}: {
  companySlug: string;
  application: OverviewApplication;
}) {
  return (
    <Fade asChild>
      <li>
        <RowHeight>
          <div className={`${APPLICATION_ROW} ${ROW_HOVER}`}>
            <div className="min-w-0 wrap-anywhere">
              <ApplicationLink companySlug={companySlug} application={application} list="rating" />
              <p className="text-muted-foreground">{application.job.title}</p>
            </div>
            <span className="shrink-0 text-muted-foreground">
              <LocalDateTime iso={application.submittedAt} />
            </span>
          </div>
        </RowHeight>
      </li>
    </Fade>
  );
}
