'use client';

import Link from 'next/link';
import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { candidatesHref } from '@/components/dashboard/candidates/candidates-href';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { LocalDateTime } from '@/components/local-time';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyOverview } from '@/lib/dal';

const ROW = '-mx-2 flex flex-col gap-1 rounded-lg px-2 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4';

/**
 * The Applications an Interviewer still has to rate: the oldest few and the total. Hidden when
 * there are none. The `AnimatePresence`s let the card, and a row a refresh removes, fade out with
 * Animate UI's `Fade`.
 */
export function WaitingForRating({
  companySlug,
  waitingForRating: { items, total },
}: {
  companySlug: string;
  waitingForRating: NonNullable<CompanyOverview['waitingForRating']>;
}) {
  return (
    <AnimatePresence>
      {total > 0 && (
        <Fade key="waiting-for-rating">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <h2>Waiting for your rating</h2>
                <Badge variant="secondary">{total}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul>
                <AnimatePresence>
                  {items.map((application) => (
                    <Fade key={application.id} asChild>
                      <li className={`${ROW} transition-colors hover:bg-muted/50`}>
                        <div className="min-w-0 wrap-anywhere">
                          <Link
                            href={candidatesHref(`/dashboard/${companySlug}/jobs/${application.job.slug}/candidates`, {
                              view: 'table',
                              application: application.id,
                            })}
                            className="rounded-sm font-medium underline decoration-transparent underline-offset-4 outline-none transition-colors hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/50"
                          >
                            {application.candidate.name}
                          </Link>
                          <p className="text-muted-foreground">{application.job.title}</p>
                        </div>
                        <span className="shrink-0 text-muted-foreground">
                          <LocalDateTime iso={application.submittedAt} />
                        </span>
                      </li>
                    </Fade>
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
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-5 w-8 rounded-3xl" />
          </div>
        </CardHeader>
        <CardContent>
          {Array.from({ length: 3 }, (_, row) => (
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
