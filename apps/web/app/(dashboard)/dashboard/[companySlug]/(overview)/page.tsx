import { Suspense } from 'react';
import { CandidateDetail, CandidateDetailSkeleton } from '@/components/dashboard/candidates/candidate-detail';
import { addressedCandidate } from '@/components/dashboard/overview/review-href';

/**
 * Next.js can't check this page for instant navigation, because a closed sheet doesn't render it, and
 * would report that on every load in development. It never blocks: everything it reads is in `<Suspense>`
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/route-segment-config/instant.md).
 */
export const instant = false;

type Props = PageProps<'/dashboard/[companySlug]'>;

/**
 * The candidate in the address (?candidate=…&job=…), which the layout puts in the sheet over the
 * overview's lists. Without one it renders nothing. The lists are in the layout because a page is
 * rendered again when its query changes and a layout is not
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/layout.md), so going from one person
 * to the next reads only that person.
 */
export default function OverviewPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<CandidateDetailSkeleton />}>
      <Candidate params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Candidate({ params, searchParams }: Props) {
  const [{ companySlug }, query] = await Promise.all([params, searchParams]);
  const open = addressedCandidate(query);
  if (!open) return null;

  return <CandidateDetail companySlug={companySlug} jobSlug={open.jobSlug} applicationId={open.id} overOverview />;
}
