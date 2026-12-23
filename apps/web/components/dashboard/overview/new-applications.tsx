'use client';

import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { FlagMarker } from '@/components/dashboard/candidates/flag-marker';
import { ApplicationRow } from '@/components/dashboard/overview/application-row';
import { MarkAllSeenButton } from '@/components/dashboard/overview/mark-all-seen-button';
import { RejectedMarker } from '@/components/dashboard/overview/rejected-marker';
import { ShowAllLink } from '@/components/dashboard/overview/show-all-link';
import { ApplicationRowSkeletons, SkeletonGroup } from '@/components/dashboard/skeletons';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyOverview, NewApplication } from '@/lib/dal';

/**
 * The Member's Unseen Applications on the company overview: the newest few and the total, with
 * "Show all" to the page of all of them when there are more. The section stays when there are none. Rows fade in and out with Animate UI's `Fade` (a client
 * component because `AnimatePresence` has to outlive a row that a refresh removes).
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
        <ul>
          <AnimatePresence>
            {items.map((application) => (
              <NewApplicationRow key={application.id} companySlug={companySlug} application={application} />
            ))}
          </AnimatePresence>
        </ul>
        {items.length === 0 && (
          <Fade>
            <Empty className="p-4">
              <EmptyDescription>No new applications.</EmptyDescription>
            </Empty>
          </Fade>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * One row of New applications, for a list inside an `AnimatePresence`. The marker is beside the name
 * link, not inside it, because it is a button with a tooltip.
 */
export function NewApplicationRow({ companySlug, application }: { companySlug: string; application: NewApplication }) {
  const { marker } = application;
  return (
    <ApplicationRow
      companySlug={companySlug}
      application={application}
      beside={
        <>
          {marker?.type === 'flagged' && <FlagMarker flags={marker.flags} />}
          {marker?.type === 'rejected' && <RejectedMarker reasons={marker.reasons} />}
        </>
      }
    />
  );
}

/** The section while it loads: the heading, then five rows of name, job title and date. */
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
          <ApplicationRowSkeletons rows={5} />
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
