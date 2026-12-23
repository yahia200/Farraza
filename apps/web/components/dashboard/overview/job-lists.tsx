'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { CopyJobLinkButton } from '@/components/dashboard/jobs/copy-job-link-button';
import { LINK, ROW, ROW_HOVER } from '@/components/dashboard/overview/list-classes';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { LocalDate } from '@/components/local-time';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { CompanyOverview } from '@/lib/dal';

const JOB_ROW = `${ROW} items-center justify-between gap-4`;

/** The open Jobs where something happened last: opened, or applied to. */
export function RecentJobs({ companySlug, jobs }: { companySlug: string; jobs: CompanyOverview['recentJobs'] }) {
  return (
    <JobList
      companySlug={companySlug}
      title="Recent jobs"
      jobs={jobs}
      detail={({ lastApplicationAt, openedAt }) =>
        lastApplicationAt ? (
          <>
            Last application <LocalDate iso={lastApplicationAt} />
          </>
        ) : (
          <>
            Opened <LocalDate iso={openedAt} />
          </>
        )
      }
    />
  );
}

/** Open Jobs with no Application for 14 days: the longest quiet few and the total. */
export function QuietJobs({
  companySlug,
  quietJobs: { items, total },
}: {
  companySlug: string;
  quietJobs: NonNullable<CompanyOverview['quietJobs']>;
}) {
  return <JobList companySlug={companySlug} title="Quiet jobs" jobs={items} total={total} />;
}

/**
 * A card of Job shortcuts: the title opens the Job's candidates, the button copies its apply link,
 * and "Show all" opens the Jobs page. Nothing at all when there are no Jobs to show.
 */
function JobList<Job extends { title: string; slug: string }>({
  companySlug,
  title,
  jobs,
  total,
  detail,
}: {
  companySlug: string;
  title: string;
  jobs: Job[];
  total?: number;
  /** The muted line under a Job's title, for the lists that have one. */
  detail?: (job: Job) => ReactNode;
}) {
  if (jobs.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <h2>{title}</h2>
          {total !== undefined && <Badge variant="secondary">{total}</Badge>}
        </CardTitle>
        <CardAction>
          <Link href={`/dashboard/${companySlug}/jobs`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Show all<span className="sr-only"> jobs</span>
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ul>
          <AnimatePresence>
            {jobs.map((job) => (
              <Fade key={job.slug} asChild>
                <li className={`${JOB_ROW} ${ROW_HOVER}`}>
                  <div className="min-w-0 wrap-anywhere">
                    <Link
                      href={`/dashboard/${companySlug}/jobs/${job.slug}/candidates`}
                      className={`${LINK} font-medium`}
                    >
                      {job.title}
                    </Link>
                    {detail && <p className="text-muted-foreground">{detail(job)}</p>}
                  </div>
                  <CopyJobLinkButton companySlug={companySlug} jobSlug={job.slug} status="open" variant="icon" />
                </li>
              </Fade>
            ))}
          </AnimatePresence>
        </ul>
      </CardContent>
    </Card>
  );
}

/** Recent jobs while it loads: the heading, then three rows of title, date and copy button. */
export function RecentJobsSkeleton() {
  return <JobListSkeleton label="Loading recent jobs" rows={3} detail />;
}

/** Quiet jobs while it loads: the heading with its count, then rows of title and copy button. */
export function QuietJobsSkeleton() {
  return <JobListSkeleton label="Loading quiet jobs" rows={3} count />;
}

function JobListSkeleton({
  label,
  rows,
  count,
  detail,
}: {
  label: string;
  rows: number;
  count?: boolean;
  detail?: boolean;
}) {
  return (
    <SkeletonGroup label={label}>
      <Card aria-hidden="true">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-28" />
            {count && <Skeleton className="h-5 w-8 rounded-3xl" />}
          </div>
          <CardAction>
            <Skeleton className="h-8 w-20 rounded-4xl" />
          </CardAction>
        </CardHeader>
        <CardContent>
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className={JOB_ROW}>
              <div className="flex flex-col">
                <div className="flex h-5 items-center">
                  <Skeleton className="h-4 w-40" />
                </div>
                {detail && (
                  <div className="flex h-5 items-center">
                    <Skeleton className="h-3.5 w-48" />
                  </div>
                )}
              </div>
              <Skeleton className="size-7" />
            </div>
          ))}
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
