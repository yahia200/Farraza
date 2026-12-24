import { canManageJobs, canMoveApplications, highlightableQuestions } from '@repo/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CandidateSheet } from '@/components/dashboard/candidates/candidate-sheet';
import { candidatesPath } from '@/components/dashboard/candidates/candidates-href';
import { CandidatesViews } from '@/components/dashboard/candidates/candidates-views';
import { CandidatesViewToggle } from '@/components/dashboard/candidates/candidates-view-toggle';
import { HighlightedQuestionsPicker } from '@/components/dashboard/candidates/highlighted-questions-picker';
import { JobPageTransition } from '@/components/dashboard/jobs/job-page-transition';
import { JobPage, type LoadedJob } from '@/components/dashboard/jobs/job-page';
import { CandidatesSkeleton } from '@/components/dashboard/skeletons';
import { getJobForm, getPipelineBoard, type MyCompany, toHighlightedQuestion } from '@/lib/dal';

export const metadata: Metadata = { title: 'Candidates · Farraza' };

/**
 * Everyone who applied to the job. Every member can view it, interviewers
 * too; those who can move candidates (canMoveApplications) can also do so
 * from the board (drag, or the card's Select) and from the detail sheet.
 * ?view=table|board picks the view (table by default). Those who can manage
 * jobs (canManageJobs) also get the Highlighted questions picker beside the
 * view toggle, once the job has a published form. The rating Criteria are
 * chosen on the Settings tab.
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
      {/* Its own boundary, so a candidate's sheet doesn't wait for the list. */}
      <Suspense fallback={null}>
        <CandidateSheet>{children}</CandidateSheet>
      </Suspense>
    </>
  );
}

async function Candidates({ company, job }: { company: MyCompany; job: LoadedJob }) {
  const canManage = canManageJobs(company.role);
  // One fetch of the board feeds both views. The form is read only for the
  // Highlighted questions picker, which interviewers don't get.
  const [{ columns, highlightedQuestions }, form] = await Promise.all([
    getPipelineBoard(company.slug, job.slug),
    canManage ? getJobForm(company.slug, job.slug) : null,
  ]);
  // The latest published form's Questions, never the draft's: the list shows what applicants are asked now.
  const pickerQuestions = form?.published
    ? highlightableQuestions(form.published.fields).map(toHighlightedQuestion)
    : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <CandidatesViewToggle basePath={candidatesPath(company.slug, job.slug)} />
        {pickerQuestions && (
          <HighlightedQuestionsPicker
            companySlug={company.slug}
            jobSlug={job.slug}
            questions={pickerQuestions}
            savedKeys={job.highlightedQuestionKeys}
          />
        )}
      </div>
      <CandidatesViews
        columns={columns}
        highlightedQuestions={highlightedQuestions}
        stages={job.stages}
        requirementCount={job.requirements.length}
        companySlug={company.slug}
        jobSlug={job.slug}
        canMove={canMoveApplications(company.role)}
      />
    </div>
  );
}
