import { canMoveApplications } from '@repo/shared';
import { Suspense } from 'react';
import { CandidateDetail, CandidateDetailSkeleton } from '@/components/dashboard/candidates/candidate-detail';
import { getCompany, getJob } from '@/lib/dal';

type Params = PageProps<'/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]'>['params'];

/**
 * One candidate's URL. The Candidates layout above draws the list and puts this inside the sheet, so
 * this renders only what the sheet shows: the company (the viewer's role), the job (stages and rating
 * Criteria) and the application.
 */
export default function CandidatePage({
  params,
}: PageProps<'/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]'>) {
  return (
    <Suspense fallback={<CandidateDetailSkeleton />}>
      <Candidate params={params} />
    </Suspense>
  );
}

async function Candidate({ params }: { params: Params }) {
  const { companySlug, jobSlug, applicationId } = await params;
  const [company, job] = await Promise.all([getCompany(companySlug), getJob(companySlug, jobSlug)]);

  return (
    <CandidateDetail
      companySlug={company.slug}
      jobSlug={job.slug}
      applicationId={applicationId}
      stages={job.stages}
      canMove={canMoveApplications(company.role)}
      ratingCriteria={job.ratingCriteria}
    />
  );
}
