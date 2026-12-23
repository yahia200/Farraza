'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { CloseJobButton } from '@/components/dashboard/jobs/close-job-button';
import { CopyJobLinkButton } from '@/components/dashboard/jobs/copy-job-link-button';
import { LINK, ROW, ROW_HOVER } from '@/components/dashboard/overview/list-classes';
import { ShowAllLink, ShowAllSkeleton } from '@/components/dashboard/overview/show-all-link';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { InfoTooltip } from '@/components/info-tooltip';
import { LocalDate } from '@/components/local-time';
import { Badge } from '@/components/ui/badge';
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
  return (
    <JobList
      companySlug={companySlug}
      title="Quiet jobs"
      info={
        <InfoTooltip label="About quiet jobs">
          Jobs that had no application in the last 14 days.
        </InfoTooltip>
      }
      jobs={items}
      total={total}
      action={(job) => (
        <CloseJobButton companySlug={companySlug} jobSlug={job.slug} jobTitle={job.title} size="sm" />
      )}
    />
  );
}

/**
 * A card of Job shortcuts: the title opens the Job's candidates, the button copies its apply link,
 * and "Show all" opens the Jobs page. Nothing at all when there are no Jobs to show; the card fades
 * out when the last one leaves.
 */
function JobList<Job extends { title: string; slug: string }>({
  companySlug,
  title,
  info,
  jobs,
  total,
  detail,
  action,
}: {
  companySlug: string;
  title: string;
  /** The "?" beside the heading, for the list whose rule the title doesn't give. */
  info?: ReactNode;
  jobs: Job[];
  total?: number;
  /** The muted line under a Job's title, for the lists that have one. */
  detail?: (job: Job) => ReactNode;
  /** A button before "Copy job link", for the list that has one. */
  action?: (job: Job) => ReactNode;
}) {
  return (
    <AnimatePresence>
      {jobs.length > 0 && (
        <Fade key="job-list">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <h2>{title}</h2>
                {info}
                {total !== undefined && <Badge variant="secondary">{total}</Badge>}
              </CardTitle>
              <CardAction>
                <ShowAllLink href={`/dashboard/${companySlug}/jobs`} subject="jobs" />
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
                        <div className="flex shrink-0 items-center gap-1">
                          {action?.(job)}
                          <CopyJobLinkButton companySlug={companySlug} jobSlug={job.slug} status="open" variant="icon" />
                        </div>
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

/** Recent jobs while it loads: the heading, then three rows of title, date and copy button. */
export function RecentJobsSkeleton() {
  return <JobListSkeleton label="Loading recent jobs" rows={3} detail />;
}

/** Quiet jobs while it loads: the heading with its count, then rows of title and copy button. */
export function QuietJobsSkeleton() {
  return <JobListSkeleton label="Loading quiet jobs" rows={3} count info close />;
}

function JobListSkeleton({
  label,
  rows,
  count,
  info,
  detail,
  close,
}: {
  label: string;
  rows: number;
  count?: boolean;
  info?: boolean;
  detail?: boolean;
  close?: boolean;
}) {
  return (
    <SkeletonGroup label={label}>
      <Card aria-hidden="true">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-28" />
            {info && <Skeleton className="size-6 rounded-full" />}
            {count && <Skeleton className="h-5 w-8 rounded-3xl" />}
          </div>
          <ShowAllSkeleton />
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
              <div className="flex items-center gap-1">
                {close && <Skeleton className="h-7 w-20 rounded-4xl" />}
                <Skeleton className="size-7" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
