'use client';

import Link from 'next/link';
import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyOverview } from '@/lib/dal';

const HEADING = 'flex items-center justify-between gap-4';

const ROW = '-mx-2 flex rounded-lg px-2 py-2';

const LINK =
  'rounded-sm underline decoration-transparent underline-offset-4 outline-none transition-colors hover:decoration-current focus-visible:ring-[3px] focus-visible:ring-ring/50';

/**
 * The company's draft Jobs on the overview: the newest few and the total, each opening its form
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
      <CardHeader>
        <div className={HEADING}>
          <CardTitle className="flex items-center gap-2">
            <h2>Unfinished drafts</h2>
            <Badge variant="secondary">{total}</Badge>
          </CardTitle>
          <Link href={`/dashboard/${companySlug}/jobs`} className={`${LINK} text-muted-foreground hover:text-foreground`}>
            Show all
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        <ul>
          <AnimatePresence>
            {items.map((job) => (
              <Fade key={job.slug} asChild>
                <li className={`${ROW} transition-colors hover:bg-muted/50`}>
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
        <CardHeader>
          <div className={HEADING}>
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-5 w-8 rounded-3xl" />
            </div>
            <Skeleton className="h-4 w-16" />
          </div>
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
