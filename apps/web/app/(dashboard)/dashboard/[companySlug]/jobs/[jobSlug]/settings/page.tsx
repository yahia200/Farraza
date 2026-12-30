import type { Metadata } from 'next';
import Link from 'next/link';
import { canManageJobs, REQUIREMENT_KEYWORDS_LIMIT, REQUIREMENTS_LIMIT } from '@repo/shared';
import { InfoTooltip } from '@/components/info-tooltip';
import { JobPage, type LoadedJob } from '@/components/dashboard/jobs/job-page';
import { JobPageTransition } from '@/components/dashboard/jobs/job-page-transition';
import { RatingCriteriaSection } from '@/components/dashboard/jobs/settings/rating-criteria-section';
import { RecheckControl } from '@/components/dashboard/jobs/settings/recheck-control';
import { RequirementsEditor } from '@/components/dashboard/jobs/settings/requirements-editor';
import { ScreeningRulesEditor } from '@/components/dashboard/jobs/settings/screening-rules-editor';
import { SettingsSaveProvider } from '@/components/dashboard/jobs/settings/settings-save';
import { JobSettingsSkeleton } from '@/components/dashboard/skeletons';
import { getJobForm, type MyCompany } from '@/lib/dal';

export const metadata: Metadata = { title: 'Job settings · Farraza' };

/**
 * The job's settings: Screening rules and rating Criteria. Only people who can manage jobs
 * (canManageJobs) get the editors; interviewers see a note instead. The rules are about the latest
 * published form, never the draft, because that is what applicants answer and what the API checks.
 */
export default function JobSettingsPage({ params }: PageProps<'/dashboard/[companySlug]/jobs/[jobSlug]/settings'>) {
  return (
    <JobPageTransition>
      <JobPage params={params} fallback={<JobSettingsSkeleton />}>
        {(company, job) => <Settings company={company} job={job} />}
      </JobPage>
    </JobPageTransition>
  );
}

async function Settings({ company, job }: { company: MyCompany; job: LoadedJob }) {
  if (!canManageJobs(company.role)) {
    return (
      <p className="max-w-3xl rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        Only admins and recruiters can change a job&apos;s requirements, screening rules and rating criteria.
      </p>
    );
  }

  const { published } = await getJobForm(company.slug, job.slug);

  return (
    <SettingsSaveProvider>
      {/* Two columns from xl: the rules on the left, the two shorter sections stacked on the right.
          grid-cols-1 lets the one column shrink below its content, so a card header's long text truncates. */}
      <div className="grid grid-cols-1 gap-16 xl:grid-cols-2 xl:items-start">
        <section aria-labelledby="screening-rules-title" className="flex flex-col gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1">
              <h2 id="screening-rules-title" className="font-heading text-base font-semibold">
                Screening rules
              </h2>
              <InfoTooltip label="About screening rules">
                Each rule checks one answer when someone applies, then rejects or flags the application. Skipped questions are ignored. Changing a rule doesn&apos;t affect people who already applied.
              </InfoTooltip>
            </div>
            {published && <p className="text-sm text-muted-foreground">Several rules can be about the same question.</p>}
          </div>
          {published ? (
            <ScreeningRulesEditor
              key={published.version}
              companySlug={company.slug}
              jobSlug={job.slug}
              fields={published.fields}
              savedRules={job.screeningRules}
            />
          ) : (
            <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
              Screening rules are about the questions on the application form, so the form comes first.{' '}
              <Link
                href={`/dashboard/${company.slug}/jobs/${job.slug}/form`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Build and publish the form
              </Link>
              , then come back.
            </p>
          )}
        </section>
        <div className="flex flex-col gap-16">
          <section aria-labelledby="requirements-title" className="flex flex-col gap-3">
            <RecheckControl
              companySlug={company.slug}
              jobSlug={job.slug}
              requirementsVersion={job.requirementsVersion}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <h2 id="requirements-title" className="font-heading text-base font-semibold">
                    Requirements
                  </h2>
                  <InfoTooltip label="About requirements">
                    What a candidate should have, each with optional keywords that count as evidence in their CV. Candidates are checked against these and the result is shown to your team as advice: CV matching never rejects anyone. Editing requirements leaves the results already shown alone until you re-check candidates.
                  </InfoTooltip>
                </div>
                <p className="text-sm text-muted-foreground">
                  Up to {REQUIREMENTS_LIMIT} requirements, {REQUIREMENT_KEYWORDS_LIMIT} keywords each.
                </p>
              </div>
            </RecheckControl>
            <RequirementsEditor
              key={job.requirementsVersion}
              companySlug={company.slug}
              jobSlug={job.slug}
              savedRequirements={job.requirements}
              savedVersion={job.requirementsVersion}
              locked={job.requirementsLocked}
            />
          </section>
          <RatingCriteriaSection companySlug={company.slug} jobSlug={job.slug} savedKeys={job.ratingCriteria} />
        </div>
      </div>
    </SettingsSaveProvider>
  );
}
