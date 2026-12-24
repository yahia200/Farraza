'use client';

import Link from 'next/link';
import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { CARD_TITLE, HEADER_ACTION, LINK, ROW, ROW_HOVER } from '@/components/dashboard/overview/list-classes';
import { ShowAllLink, ShowAllSkeleton } from '@/components/dashboard/overview/show-all-link';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyOverview } from '@/lib/dal';

/**
 * The company's draft Jobs on the overview: the newest few, each opening its form
 * builder. The section is hidden when there are none. Rows fade like the New applications ones.
 */
export function UnfinishedDrafts({
  companySlug,
  drafts: { items, total },
}: {
  companySlug: string;
  drafts: NonNullable<CompanyOverview['unfinishedDrafts']>;
}) {
  if (total === 0) return null;

  return (
    <Card>
      <CardHeader className="items-center">
        <CardTitle className={CARD_TITLE}>
          <h2>Unfinished drafts</h2>
        </CardTitle>
        <CardAction className={HEADER_ACTION}>
          <ShowAllLink href={`/dashboard/${companySlug}/jobs?status=draft`} subject="draft jobs" />
        </CardAction>
      </CardHeader>
      <CardContent>
        <ul>
          <AnimatePresence>
            {items.map((job) => (
              <Fade key={job.slug} asChild>
                <li className={`${ROW} ${ROW_HOVER}`}>
                  <Link
                    href={`/dashboard/${companySlug}/jobs/${job.slug}/form`}
                    className={`${LINK} min-w-0 font-medium wrap-anywhere`}
                  >
                    {job.title}
                  </Link>
                </li>
              </Fade>
            ))}
          </AnimatePresence>
        </ul>
      </CardContent>
    </Card>
  );
}

/** The section while it loads: the heading and "Show all", then three rows of job title. */
export function UnfinishedDraftsSkeleton() {
  return (
    <SkeletonGroup label="Loading unfinished drafts">
      <Card aria-hidden="true">
        <CardHeader className="items-center">
          <Skeleton className="h-7 w-36" />
          <ShowAllSkeleton />
        </CardHeader>
        <CardContent>
          {Array.from({ length: 3 }, (_, row) => (
            <div key={row} className={ROW}>
              <div className="flex h-5 items-center">
                <Skeleton className="h-4 w-48" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
