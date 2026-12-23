'use client';

import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { MarkAllSeenButton } from '@/components/dashboard/overview/mark-all-seen-button';
import { NewApplicationsTable } from '@/components/dashboard/overview/new-applications-table';
import { ShowAllLink } from '@/components/dashboard/overview/show-all-link';
import { NewApplicationsTableSkeleton, SkeletonGroup } from '@/components/dashboard/skeletons';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyOverview } from '@/lib/dal';

/**
 * The Member's Unseen Applications on the company overview: the newest few and the total, with
 * "Show all" to the page of all of them when there are more. The section stays when there are none. The
 * table's rows fade in and out (`DataTable`'s `animateRows`).
 */
export function NewApplications({
  companySlug,
  newApplications: { items, total },
}: {
  companySlug: string;
  newApplications: CompanyOverview['newApplications'];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>New applications</h2>
          {total > 0 && <Badge variant="secondary">{total}</Badge>}
        </CardTitle>
        {/* On a phone the two buttons take their own row, so the heading keeps its width. */}
        <CardAction className="flex items-center gap-1 max-sm:col-span-full max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-2">
          <AnimatePresence initial={false}>
            {total > items.length && (
              <Fade key="show-all">
                <ShowAllLink href={`/dashboard/${companySlug}/new-applications`} subject="new applications" />
              </Fade>
            )}
            {total > 0 && (
              <Fade key="mark-all-seen">
                <MarkAllSeenButton companySlug={companySlug} />
              </Fade>
            )}
          </AnimatePresence>
        </CardAction>
      </CardHeader>
      <CardContent>
        <NewApplicationsTable companySlug={companySlug} data={items} />
      </CardContent>
    </Card>
  );
}

/** The section while it loads: the heading, then a table of five rows. */
export function NewApplicationsSkeleton() {
  return (
    <SkeletonGroup label="Loading new applications">
      <Card aria-hidden="true">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-5 w-8 rounded-3xl" />
          </div>
          <CardAction className="max-sm:col-span-full max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-2">
            <Skeleton className="h-7 w-36 rounded-4xl" />
          </CardAction>
        </CardHeader>
        <CardContent>
          <NewApplicationsTableSkeleton rows={5} />
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
