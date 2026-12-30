import { canManageJobs, canMoveApplications } from '@repo/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CandidateSheet } from '@/components/dashboard/candidates/candidate-sheet';
import { candidatesPath } from '@/components/dashboard/candidates/candidates-href';
import { CandidatesViews } from '@/components/dashboard/candidates/candidates-views';
import { CandidatesViewToggle } from '@/components/dashboard/candidates/candidates-view-toggle';
import { HighlightedQuestionsPicker } from '@/components/dashboard/candidates/highlighted-questions-picker';
import { RefreshOutdatedBoard } from '@/components/dashboard/candidates/outdated-board';
import { JobPageTransition } from '@/components/dashboard/jobs/job-page-transition';
import { JobPage, type LoadedJob } from '@/components/dashboard/jobs/job-page';
import { CandidatesSkeleton } from '@/components/dashboard/skeletons';
import { getPipelineBoard, type MyCompany } from '@/lib/dal';

export const metadata: Metadata = { title: 'Candidates · Farraza' };

/**
 * Everyone who applied to the job. Every member can view it, interviewers
 * too; those who can move candidates (canMoveApplications) can also do so
 * from the board (drag, or the card's Select) and from the detail sheet.
 * ?view=table|board picks the view (table by default). Those who can manage
 * jobs also get the Highlighted questions picker beside the view toggle, once
 * the job has a published form: the board carries its choices only then. The
 * rating Criteria are chosen on the Settings tab.
 *
 * The list is in this layout and each candidate is a route below it
 * (candidates/[applicationId], shown in the sheet), so opening or closing a
 * candidate renders only that route: a layout isn't rendered again
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/layout.md).
 */
export default function CandidatesLayout({
  children,
  params,
}: LayoutProps<'/dashboard/[companySlug]/jobs/[jobSlug]/candidates'>) {
  return (
    <>
      {/* In the layout, not a page: the tab's content is here, and the layout enters and leaves with the tab. */}
      <JobPageTransition>
        <JobPage params={params} fallback={<CandidatesSkeleton />}>
          {(company, job) => <Candidates company={company} job={job} />}
        </JobPage>
      </JobPageTransition>
      <RefreshOutdatedBoard />
      {/* Its own boundary, so a candidate's sheet doesn't wait for the list. */}
      <Suspense fallback={null}>
        <CandidateSheet>{children}</CandidateSheet>
      </Suspense>
    </>
  );
}

async function Candidates({ company, job }: { company: MyCompany; job: LoadedJob }) {
  // One fetch of the board feeds both views and the picker.
  const { columns, highlightedQuestions, highlightQuestionChoices, matchRank } = await getPipelineBoard(
    company.slug,
    job.slug,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <CandidatesViewToggle basePath={candidatesPath(company.slug, job.slug)} />
        {highlightQuestionChoices && (
          <HighlightedQuestionsPicker
            companySlug={company.slug}
            jobSlug={job.slug}
            questions={highlightQuestionChoices}
            savedKeys={job.highlightedQuestionKeys}
          />
        )}
      </div>
      <CandidatesViews
        columns={columns}
        highlightedQuestions={highlightedQuestions}
        stages={job.stages}
        matchRank={matchRank}
        companySlug={company.slug}
        jobSlug={job.slug}
        canMove={canMoveApplications(company.role)}
        canRecheck={canManageJobs(company.role)}
      />
    </div>
  );
}
