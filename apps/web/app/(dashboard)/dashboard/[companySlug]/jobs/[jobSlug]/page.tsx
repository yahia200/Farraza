import type { Metadata } from 'next';
import { canManageJobs } from '@repo/shared';
import { JobDetailsForm } from '@/components/dashboard/jobs/job-details-form';
import { JobPageTransition } from '@/components/dashboard/jobs/job-page-transition';
import { JobPage } from '@/components/dashboard/jobs/job-page';
import { JobOverviewSkeleton } from '@/components/dashboard/skeletons';
import { LocalDate } from '@/components/local-time';

export const metadata: Metadata = { title: 'Job · Farraza' };

/** Overview: edit the title and description; see the dates. */
export default function JobOverviewPage({ params }: PageProps<'/dashboard/[companySlug]/jobs/[jobSlug]'>) {
  return (
    <JobPageTransition>
      <JobPage params={params} fallback={<JobOverviewSkeleton />}>
        {(company, job) => (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
            {/* key: fresh default values if the job changes underneath. */}
            <JobDetailsForm key={job.id} companySlug={company.slug} job={job} canEdit={canManageJobs(company.role)} />
            <aside className="text-sm">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-muted-foreground">Created</dt>
                <dd>
                  <LocalDate iso={job.createdAt} />
                </dd>
                {job.openedAt && (
                  <>
                    <dt className="text-muted-foreground">Opened</dt>
                    <dd>
                      <LocalDate iso={job.openedAt} />
                    </dd>
                  </>
                )}
                {job.closedAt && (
                  <>
                    <dt className="text-muted-foreground">Closed</dt>
                    <dd>
                      <LocalDate iso={job.closedAt} />
                    </dd>
                  </>
                )}
              </dl>
            </aside>
          </div>
        )}
      </JobPage>
    </JobPageTransition>
  );
}
