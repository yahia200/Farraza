'use client';

import Link from 'next/link';
import { LINK } from '@/components/dashboard/overview/list-classes';
import { useCandidateSheetHost } from './candidate-sheet-host';
import { candidatesPath } from './candidates-href';

/** The Job someone applied for, linking to its Candidates: for the sheet over the overview. */
export function CandidateJobLink({
  companySlug,
  jobSlug,
  jobTitle,
}: {
  companySlug: string;
  jobSlug: string;
  jobTitle: string;
}) {
  const host = useCandidateSheetHost();
  return (
    <Link
      href={candidatesPath(companySlug, jobSlug)}
      onNavigate={() => host?.onLeave()}
      className={`${LINK} self-start wrap-anywhere`}
    >
      {jobTitle}
    </Link>
  );
}
