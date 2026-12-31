import Link from 'next/link';
import { ArrowLeftIcon } from 'lucide-react';
import { applicationLimitNote, canManageJobs } from '@repo/shared';
import { CopyJobLinkButton } from '@/components/dashboard/jobs/copy-job-link-button';
import { JobPage } from '@/components/dashboard/jobs/job-page';
import { JobStatusActions } from '@/components/dashboard/jobs/job-status-actions';
import { JobStatusBadge } from '@/components/dashboard/jobs/job-status-badge';
import { JobTabs } from '@/components/dashboard/jobs/job-tabs';
import { JobHeaderSkeleton } from '@/components/dashboard/skeletons';
import { getJobForm } from '@/lib/dal';

/**
 * Shared by a job's sections (Overview, Application form, Candidates, Settings).
 * Awaits nothing at the top: the header waits for params and data behind
 * <Suspense> (inside JobPage), the tabs and {children} stay in the static shell.
 */
export default function JobLayout({ children, params }: LayoutProps<'/dashboard/[companySlug]/jobs/[jobSlug]'>) {
  return (
    <div className="flex flex-col gap-4">
      <JobPage params={params} fallback={<JobHeaderSkeleton />}>
        {(company, job) => (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <Link
                href={`/dashboard/${company.slug}/jobs`}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <ArrowLeftIcon className="size-3" />
                Jobs
              </Link>
              <div className="flex items-center gap-2">
                <h1 className="font-heading text-xl font-semibold">{job.title}</h1>
                <JobStatusBadge status={job.status} full={job.full} />
              </div>
              {canManageJobs(company.role) && <ApplicationLimitNote applicationCount={job.applicationCount} />}
            </div>
            <div className="flex items-start gap-2">
              {job.status === 'open' && (
              <CopyJobLinkButton companySlug={company.slug} jobSlug={job.slug} status={job.status} variant="label" />
              )}
              {canManageJobs(company.role) && <JobStatusActionsSlot companySlug={company.slug} job={job} />}
            </div>
          </div>
        )}
      </JobPage>
      <JobTabs />
      {children}
    </div>
  );
}

/** "87 of 100 applications" once the job is nearly full, and nothing before that. */
function ApplicationLimitNote({ applicationCount }: { applicationCount: number }) {
  const note = applicationLimitNote(applicationCount);
  return note && <p className="text-sm text-muted-foreground">{note}</p>;
}

/**
 * Loads whether a form is published, so "Open" can say why it's disabled. An open
 * Job has one (the API refuses to open it otherwise), so nothing is read for it.
 * getJobForm() is the call the pages make, so both share one request.
 */
async function JobStatusActionsSlot({ companySlug, job }: { companySlug: string; job: { slug: string; status: 'draft' | 'open' | 'closed' } }) {
  const published = job.status === 'open' || (await getJobForm(companySlug, job.slug)).published !== null;
  return (
    <JobStatusActions companySlug={companySlug} jobSlug={job.slug} status={job.status} hasPublishedForm={published} />
  );
}
