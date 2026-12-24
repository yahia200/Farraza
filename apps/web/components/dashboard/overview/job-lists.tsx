'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { AutoHeight } from '@animate-ui/react/primitives/effects/auto-height';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { candidatesPath } from '@/components/dashboard/candidates/candidates-href';
import { CloseJobButton } from '@/components/dashboard/jobs/close-job-button';
import { CopyJobLinkButton } from '@/components/dashboard/jobs/copy-job-link-button';
import { CARD_TITLE, HEADER_ACTION, LINK, ROW, ROW_HOVER } from '@/components/dashboard/overview/list-classes';
import { ShowAllLink, ShowAllSkeleton } from '@/components/dashboard/overview/show-all-link';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { InfoTooltip } from '@/components/info-tooltip';
import { LocalDate } from '@/components/local-time';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { CompanyOverview } from '@/lib/dal';

const JOB_ROW = `${ROW} items-center justify-between gap-4`;

/** Dims the unchosen item, because the selected fill is nearly the card's colour in the dark theme. */
const VIEW_ITEM_CLASS = 'text-muted-foreground aria-pressed:text-foreground';

type View = 'recent' | 'quiet';

// The header wraps, so the toggle sits beside the title where the card is wide enough (a container
// query on the header) and on its own row under it otherwise. Beside the title, its negative margin
// keeps the 32px toggle from making the row taller than the other cards' headers.
const JOBS_HEADER = 'flex flex-wrap items-center gap-x-3 gap-y-4';
const TOGGLE_ROW =
  'order-last flex basis-full items-center gap-2 @min-[26rem]/card-header:order-none @min-[26rem]/card-header:-my-0.5 @min-[26rem]/card-header:basis-auto';
const JOBS_ACTION = `${HEADER_ACTION} ml-auto`;

/**
 * The open Jobs on the overview, in one card with a toggle between two lists: Recent (where
 * something happened last: opened, or applied to) and Quiet (no Application for 14 days: the
 * longest quiet few and the total). With only one list to show there is no toggle and the heading
 * names it. Nothing at all with neither; the card fades out when its last Job leaves.
 */
export function JobsCard({
  companySlug,
  recentJobs,
  quietJobs,
}: {
  companySlug: string;
  recentJobs: CompanyOverview['recentJobs'];
  quietJobs?: CompanyOverview['quietJobs'];
}) {
  const [picked, setPicked] = useState<View>('recent');
  const quiet = quietJobs?.items ?? [];
  const both = recentJobs.length > 0 && quiet.length > 0;
  // An empty list is never the one shown, so closing the last quiet Job goes back to Recent.
  const view: View = quiet.length === 0 ? 'recent' : recentJobs.length === 0 ? 'quiet' : picked;

  const quietInfo = (
    <InfoTooltip label="About quiet jobs">Jobs that had no application in the last 14 days.</InfoTooltip>
  );

  return (
    <AnimatePresence>
      {(recentJobs.length > 0 || quiet.length > 0) && (
        <Fade key="jobs-card">
          <Card>
            <CardHeader className={JOBS_HEADER}>
              <CardTitle className={CARD_TITLE}>
                <h2>{both ? 'Jobs' : view === 'recent' ? 'Recent jobs' : 'Quiet jobs'}</h2>
                {!both && view === 'quiet' && (
                  <>
                    {quietInfo}
                    <Badge variant="secondary">{quietJobs?.total}</Badge>
                  </>
                )}
              </CardTitle>
              {both && (
                <div className={TOGGLE_ROW}>
                  <ToggleGroup
                    aria-label="Which jobs to show"
                    variant="outline"
                    size="sm"
                    spacing={0}
                    value={[view]}
                    // Pressing the pressed item gives `[]`: one list always stays chosen.
                    onValueChange={([next]) => next && setPicked(next as View)}
                  >
                    <ToggleGroupItem value="recent" className={VIEW_ITEM_CLASS}>
                      Recent
                    </ToggleGroupItem>
                    <ToggleGroupItem value="quiet" className={VIEW_ITEM_CLASS}>
                      Quiet
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <AnimatePresence initial={false}>
                    {view === 'quiet' && <Fade key="quiet-info">{quietInfo}</Fade>}
                  </AnimatePresence>
                </div>
              )}
              <CardAction className={JOBS_ACTION}>
                <ShowAllLink href={`/dashboard/${companySlug}/jobs`} subject="jobs" />
              </CardAction>
            </CardHeader>
            <CardContent>
              {/* The rows reach 8px past the content, so the clipping box does too. */}
              <AutoHeight className="-mx-2">
                <div className="relative px-2">
                  <AnimatePresence initial={false} mode="popLayout">
                    <Fade key={view}>
                      {view === 'recent' ? (
                        <JobList
                          companySlug={companySlug}
                          jobs={recentJobs}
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
                      ) : (
                        <JobList
                          companySlug={companySlug}
                          jobs={quiet}
                          action={(job) => (
                            <CloseJobButton
                              companySlug={companySlug}
                              jobSlug={job.slug}
                              jobTitle={job.title}
                              size="sm"
                            />
                          )}
                        />
                      )}
                    </Fade>
                  </AnimatePresence>
                </div>
              </AutoHeight>
            </CardContent>
          </Card>
        </Fade>
      )}
    </AnimatePresence>
  );
}

/** Rows of Job shortcuts: the title opens the Job's candidates, the button copies its apply link. */
function JobList<Job extends { title: string; slug: string }>({
  companySlug,
  jobs,
  detail,
  action,
}: {
  companySlug: string;
  jobs: Job[];
  /** The muted line under a Job's title, for the list that has one. */
  detail?: (job: Job) => ReactNode;
  /** A button before "Copy job link", for the list that has one. */
  action?: (job: Job) => ReactNode;
}) {
  return (
    <ul>
      <AnimatePresence>
        {jobs.map((job) => (
          <Fade key={job.slug} asChild>
            <li className={`${JOB_ROW} ${ROW_HOVER}`}>
              <div className="min-w-0 wrap-anywhere">
                <Link href={candidatesPath(companySlug, job.slug)} className={`${LINK} font-medium`}>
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
  );
}

/**
 * The card while it loads, as it opens on Recent: the heading, the toggle for those who can have
 * quiet jobs, then three rows of title, date and copy button.
 */
export function JobsCardSkeleton({ toggle }: { toggle?: boolean }) {
  return (
    <SkeletonGroup label="Loading jobs">
      <Card aria-hidden="true">
        <CardHeader className={JOBS_HEADER}>
          <Skeleton className={toggle ? 'h-7 w-12' : 'h-7 w-28'} />
          {toggle && (
            <div className={TOGGLE_ROW}>
              <Skeleton className="h-8 w-44 rounded-3xl" />
            </div>
          )}
          <ShowAllSkeleton className="ml-auto" />
        </CardHeader>
        <CardContent>
          <div>
            {Array.from({ length: 3 }, (_, row) => (
              <div key={row} className={JOB_ROW}>
                <div className="flex flex-col">
                  <div className="flex h-5 items-center">
                    <Skeleton className="h-4 w-40" />
                  </div>
                  <div className="flex h-5 items-center">
                    <Skeleton className="h-3.5 w-48" />
                  </div>
                </div>
                <Skeleton className="size-7" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </SkeletonGroup>
  );
}
