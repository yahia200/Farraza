'use client';

import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { ApplicationRow } from '@/components/dashboard/overview/application-row';
import { ApplicationRowSkeletons, SkeletonGroup } from '@/components/dashboard/skeletons';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { CARD_TITLE } from '@/components/dashboard/overview/list-classes';
import { useOverviewLists } from '@/components/dashboard/overview/overview-review';

/**
 * The Applications an Interviewer still has to rate: the oldest few and the total, without anyone the
 * New applications table lists. Hidden when there are none, and for the other roles. The card fades with
 * Animate UI's `Fade`, and its rows open and close (`ApplicationRow`), except those it appears with.
 */
export function WaitingForRating({ companySlug }: { companySlug: string }) {
  const { items, total } = useOverviewLists().waitingForRating ?? { items: [], total: 0 };

  return (
    <AnimatePresence>
      {total > 0 && (
        <Fade key="waiting-for-rating">
          <Card>
            <CardHeader>
              <CardTitle className={CARD_TITLE}>
                <h2>Waiting for your rating</h2>
                <Badge variant="secondary">{total}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul>
                <AnimatePresence initial={false}>
                  {items.map((application) => (
                    <ApplicationRow key={application.id} companySlug={companySlug} application={application} />
                  ))}
                </AnimatePresence>
              </ul>
            </CardContent>
          </Card>
        </Fade>
      )}
    </AnimatePresence>
  );
}

/** The section while it loads: the heading, then three rows of name, job title and date. */
export function WaitingForRatingSkeleton() {
  return (
    <SkeletonGroup label="Loading applications waiting for your rating">
      <Card aria-hidden="true">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-5 w-8 rounded-3xl" />
          </div>
        </CardHeader>
        <CardContent>
          <ApplicationRowSkeletons rows={3} />
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
