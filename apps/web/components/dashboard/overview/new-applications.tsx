'use client';

import Link from 'next/link';
import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { candidatesHref } from '@/components/dashboard/candidates/candidates-href';
import { FlagMarker } from '@/components/dashboard/candidates/flag-marker';
import { MarkAllSeenButton } from '@/components/dashboard/overview/mark-all-seen-button';
import { RejectedMarker } from '@/components/dashboard/overview/rejected-marker';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { LocalDateTime } from '@/components/local-time';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyOverview, NewApplication } from '@/lib/dal';

const ROW = '-mx-2 flex flex-col gap-1 rounded-lg px-2 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4';

/**
 * The Member's Unseen Applications on the company overview: the newest few and the total. The
 * section stays when there are none. Rows fade in and out with Animate UI's `Fade` (a client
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
        <CardAction>
          <AnimatePresence initial={false}>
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
    <Fade asChild>
      <li className={`${ROW} transition-colors hover:bg-muted/50`}>
        <div className="min-w-0 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={candidatesHref(`/dashboard/${companySlug}/jobs/${application.job.slug}/candidates`, {
                view: 'table',
                application: application.id,
              })}
              className="rounded-sm font-medium underline decoration-transparent underline-offset-4 outline-none transition-colors hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {application.candidate.name}
            </Link>
            {marker?.type === 'flagged' && <FlagMarker flags={marker.flags} />}
            {marker?.type === 'rejected' && <RejectedMarker reasons={marker.reasons} />}
          </div>
          <p className="text-muted-foreground">{application.job.title}</p>
        </div>
        <span className="shrink-0 text-muted-foreground">
          <LocalDateTime iso={application.submittedAt} />
        </span>
      </li>
    </Fade>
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
          <CardAction>
            <Skeleton className="h-7 w-36 rounded-4xl" />
          </CardAction>
        </CardHeader>
        <CardContent>
          {Array.from({ length: 5 }, (_, row) => (
            <div key={row} className={ROW}>
              <div className="flex flex-col">
                <div className="flex h-5 items-center">
                  <Skeleton className="h-4 w-36" />
                </div>
                <div className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-48" />
                </div>
              </div>
              <div className="flex h-5 items-center">
                <Skeleton className="h-3.5 w-32" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
