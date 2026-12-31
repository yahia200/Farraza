import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { canManageJobs } from '@repo/shared';
import { BrandingCard } from '@/components/dashboard/branding-card';
import { CompanyPage, PageTitle } from '@/components/dashboard/company-page';
import { NewJobDialog } from '@/components/dashboard/jobs/new-job-dialog';
import { JobsCard, JobsCardSkeleton } from '@/components/dashboard/overview/job-lists';
import { NewApplications, NewApplicationsSkeleton } from '@/components/dashboard/overview/new-applications';
import { NoJobs } from '@/components/dashboard/overview/no-jobs';
import { OverviewColumns } from '@/components/dashboard/overview/overview-columns';
import { OverviewReviewProvider } from '@/components/dashboard/overview/overview-review';
import { ReviewSheet } from '@/components/dashboard/overview/review-sheet';
import { UnfinishedDrafts, UnfinishedDraftsSkeleton } from '@/components/dashboard/overview/unfinished-drafts';
import { WaitingForRating, WaitingForRatingSkeleton } from '@/components/dashboard/overview/waiting-for-rating';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { getOverview } from '@/lib/dal';

export const metadata: Metadata = { title: 'Overview · Farraza' };

/**
 * The company overview. Its lists are in this layout and only the candidate in the address is in the
 * page below it, so going through people doesn't read the lists again (see the page). The route group
 * keeps the layout off the company's other pages.
 */
export default function OverviewLayout({ params, children }: LayoutProps<'/dashboard/[companySlug]'>) {
  return (
    <CompanyPage
      params={params}
      fallback={
        <div className="flex flex-col gap-4">
          {/* The role isn't known yet, so this is only what every role gets. */}
          <SkeletonGroup label="Loading overview">
            <Skeleton className="h-7 w-40" />
          </SkeletonGroup>
          <OverviewColumns main={<NewApplicationsSkeleton />} side={<JobsCardSkeleton />} />
        </div>
      }
    >
      {(company) => (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <PageTitle title={company.name} />
            {canManageJobs(company.role) && <NewJobDialog companySlug={company.slug} />}
          </div>
          <BrandingCard company={company} />
          <Suspense
            fallback={
              <OverviewColumns
                main={
                  <>
                    <NewApplicationsSkeleton />
                    {company.role === 'interviewer' && <WaitingForRatingSkeleton />}
                  </>
                }
                side={
                  <>
                    <JobsCardSkeleton toggle={canManageJobs(company.role)} />
                    {canManageJobs(company.role) && <UnfinishedDraftsSkeleton />}
                  </>
                }
              />
            }
          >
            <OverviewSections companySlug={company.slug} canManage={canManageJobs(company.role)}>
              {children}
            </OverviewSections>
          </Suspense>
        </>
      )}
    </CompanyPage>
  );
}

/** The sections that come from the overview endpoint, in their order on a narrow screen. */
async function OverviewSections({
  companySlug,
  canManage,
  children,
}: {
  companySlug: string;
  canManage: boolean;
  /** The candidate in the address, for the sheet. */
  children: ReactNode;
}) {
  const overview = await getOverview(companySlug);
  return (
    <OverviewReviewProvider companySlug={companySlug} applications={overview.applications}>
      <OverviewColumns
        main={
          <>
            {overview.hasJobs ? (
              <NewApplications companySlug={companySlug} />
            ) : (
              <NoJobs companySlug={companySlug} canManage={canManage} />
            )}
            {overview.applications.waitingForRating && <WaitingForRating companySlug={companySlug} />}
          </>
        }
        side={
          <>
            <JobsCard companySlug={companySlug} recentJobs={overview.recentJobs} quietJobs={overview.quietJobs} />
            {overview.unfinishedDrafts && (
              <UnfinishedDrafts companySlug={companySlug} drafts={overview.unfinishedDrafts} />
            )}
          </>
        }
      />
      <ReviewSheet>{children}</ReviewSheet>
    </OverviewReviewProvider>
  );
}
