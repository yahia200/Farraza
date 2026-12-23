import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BrandingCard } from '@/components/dashboard/branding-card';
import { CompanyPage, PageTitle } from '@/components/dashboard/company-page';
import { QuietJobs, QuietJobsSkeleton, RecentJobs, RecentJobsSkeleton } from '@/components/dashboard/overview/job-lists';
import { NewApplications, NewApplicationsSkeleton } from '@/components/dashboard/overview/new-applications';
import { RefreshWhenShownAgain } from '@/components/dashboard/overview/refresh-when-shown-again';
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
          <SkeletonGroup label="Loading overview">
            <Skeleton className="h-7 w-40" />
          </SkeletonGroup>
          <NewApplicationsSkeleton />
          <RecentJobsSkeleton />
          <QuietJobsSkeleton />
        </div>
      }
    >
      {(company) => (
        <>
          <PageTitle title={company.name} />
          <BrandingCard company={company} />
          <Suspense
            fallback={
              <>
                <NewApplicationsSkeleton />
                <RecentJobsSkeleton />
                <QuietJobsSkeleton />
              </>
            }
          >
            <OverviewSections companySlug={company.slug} />
          </Suspense>
        </>
      )}
    </CompanyPage>
  );
}

/** The sections that come from the overview endpoint, in their order on the page. */
async function OverviewSections({ companySlug }: { companySlug: string }) {
  const overview = await getOverview(companySlug);
  return (
    <>
      <NewApplications companySlug={companySlug} newApplications={overview.newApplications} />
      <RecentJobs companySlug={companySlug} jobs={overview.recentJobs} />
      {overview.quietJobs && <QuietJobs companySlug={companySlug} quietJobs={overview.quietJobs} />}
      <RefreshWhenShownAgain payload={overview.newApplications.items} />
    </>
  );
}
