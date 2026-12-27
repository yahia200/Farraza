'use client';

import { AnimatePresence } from 'motion/react';
import { formatNewApplicationsTotal, NEW_APPLICATIONS_SHOWN } from '@repo/shared';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { CARD_TITLE, HEADER_ACTION } from '@/components/dashboard/overview/list-classes';
import { MarkAllSeenButton } from '@/components/dashboard/overview/mark-all-seen-button';
import { NewApplicationsTable } from '@/components/dashboard/overview/new-applications-table';
import { useOverviewLists } from '@/components/dashboard/overview/overview-review';
import { NewApplicationsTableSkeleton, SkeletonGroup } from '@/components/dashboard/skeletons';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

// On a phone the buttons take their own row, so the heading keeps its width; an empty action takes none.
const ACTION = `${HEADER_ACTION} empty:hidden max-sm:col-span-full max-sm:col-start-1 max-sm:row-start-2`;

/**
 * The Member's Unseen Applications on the company overview: the newest ten and the total ("99+" above
 * 99). Someone who is opened leaves, and the next one joins the end (`OverviewReviewProvider`). The
 * section stays when there are none. The table's rows fade in and out (`DataTable`'s `animateRows`).
 */
export function NewApplications({ companySlug }: { companySlug: string }) {
  const { items, total } = useOverviewLists().newApplications;

  return (
    <Card className="pb-0">
      <CardHeader className="items-center">
        <CardTitle className={CARD_TITLE}>
          <h2>New applications</h2>
          {total > 0 && <Badge variant="secondary">{formatNewApplicationsTotal(total)}</Badge>}
        </CardTitle>
        <CardAction className={`flex items-center gap-1 ${ACTION}`}>
          <AnimatePresence initial={false}>
            {total > 0 && (
              <Fade key="mark-all-seen">
                <MarkAllSeenButton companySlug={companySlug} />
              </Fade>
            )}
          </AnimatePresence>
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        <NewApplicationsTable companySlug={companySlug} data={items} />
      </CardContent>
    </Card>
  );
}

/** The section while it loads: the heading, then a full table. */
export function NewApplicationsSkeleton() {
  return (
    <SkeletonGroup label="Loading new applications">
      <Card aria-hidden="true" className="pb-0">
        <CardHeader className="items-center">
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-36" />
            <Skeleton className="h-5 w-8 rounded-3xl" />
          </div>
          <CardAction className={ACTION}>
            <Skeleton className="h-7 w-36 rounded-4xl" />
          </CardAction>
        </CardHeader>
        <CardContent className="px-0">
          <NewApplicationsTableSkeleton rows={NEW_APPLICATIONS_SHOWN} />
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
