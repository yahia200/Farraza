import { Suspense } from 'react';
import { CandidateDetail, CandidateDetailSkeleton } from '@/components/dashboard/candidates/candidate-detail';

type Params = PageProps<'/dashboard/[companySlug]/jobs/[jobSlug]/candidates/[applicationId]'>['params'];

/**
 * One candidate's URL. The Candidates layout above draws the list and puts this inside the sheet, so
 * this renders only what the sheet shows. The application is its one read: it carries the job's
 * stages and rating Criteria and the viewer's role, so don't ask for the company or the job here.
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

  return <CandidateDetail companySlug={companySlug} jobSlug={jobSlug} applicationId={applicationId} />;
}
