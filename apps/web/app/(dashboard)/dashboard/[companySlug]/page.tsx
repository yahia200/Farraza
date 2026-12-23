import type { Metadata } from 'next';
import { Suspense } from 'react';
import { canManageJobs } from '@repo/shared';
import { BrandingCard } from '@/components/dashboard/branding-card';
import { CompanyPage, PageTitle } from '@/components/dashboard/company-page';
import { NewJobDialog } from '@/components/dashboard/jobs/new-job-dialog';
import { QuietJobs, QuietJobsSkeleton, RecentJobs, RecentJobsSkeleton } from '@/components/dashboard/overview/job-lists';
import { NewApplications, NewApplicationsSkeleton } from '@/components/dashboard/overview/new-applications';
import { NoJobs } from '@/components/dashboard/overview/no-jobs';
import { OverviewColumns } from '@/components/dashboard/overview/overview-columns';
import { RefreshWhenShownAgain } from '@/components/dashboard/overview/refresh-when-shown-again';
import { UnfinishedDrafts, UnfinishedDraftsSkeleton } from '@/components/dashboard/overview/unfinished-drafts';
import { WaitingForRating, WaitingForRatingSkeleton } from '@/components/dashboard/overview/waiting-for-rating';
import { SkeletonGroup } from '@/components/dashboard/skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { getOverview } from '@/lib/dal';

export const metadata: Metadata = { title: 'Overview · Farraza' };

export default function OverviewPage({ params }: PageProps<'/dashboard/[companySlug]'>) {
  return (
    <CompanyPage
      params={params}
      fallback={
        <div className="flex flex-col gap-4">
          {/* The role isn't known yet, so this is only what every role gets. */}
          <SkeletonGroup label="Loading overview">
            <Skeleton className="h-7 w-40" />
          </SkeletonGroup>
          <OverviewColumns main={<NewApplicationsSkeleton />} side={<RecentJobsSkeleton />} />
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
                    <RecentJobsSkeleton />
                    {canManageJobs(company.role) && <QuietJobsSkeleton />}
                    {canManageJobs(company.role) && <UnfinishedDraftsSkeleton />}
                  </>
                }
              />
            }
          >
            <OverviewSections companySlug={company.slug} canManage={canManageJobs(company.role)} />
          </Suspense>
        </>
      )}
    </CompanyPage>
  );
}

/** The sections that come from the overview endpoint, in their order on a narrow screen. */
async function OverviewSections({ companySlug, canManage }: { companySlug: string; canManage: boolean }) {
  const overview = await getOverview(companySlug);
  return (
    <>
      <OverviewColumns
        main={
          <>
            {overview.hasJobs ? (
              <NewApplications companySlug={companySlug} newApplications={overview.newApplications} />
            ) : (
              <NoJobs canManage={canManage} />
            )}
            {overview.waitingForRating && (
              <WaitingForRating companySlug={companySlug} waitingForRating={overview.waitingForRating} />
            )}
          </>
        }
        side={
          <>
            <RecentJobs companySlug={companySlug} jobs={overview.recentJobs} />
            {overview.quietJobs && <QuietJobs companySlug={companySlug} quietJobs={overview.quietJobs} />}
            {overview.unfinishedDrafts && (
              <UnfinishedDrafts companySlug={companySlug} drafts={overview.unfinishedDrafts} />
            )}
          </>
        }
      />
      <RefreshWhenShownAgain payload={overview.newApplications.items} />
    </>
  );
}
