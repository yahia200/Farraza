import { canMoveApplications, flagMarkerLabel, ruleReasonText, screeningDisplay, type ShownRule } from '@repo/shared';
import { BanIcon, FlagIcon } from 'lucide-react';
import { LocalDate } from '@/components/local-time';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { getApplication, readApplication } from '@/lib/dal';
import { toActivityItems } from './activity-items';
import { CandidateAnswer } from './candidate-answer';
import { CandidateActivity } from './candidate-activity';
import { CandidateFile } from './candidate-file';
import { CandidateJobLink } from './candidate-job-link';
import { CandidateMove } from './candidate-move';
import { CandidateRatings } from './candidate-ratings';
import { CandidateRequirements } from './candidate-requirements';
import { CandidateStageBadges } from './candidate-stage-badges';
import { formatAnswer } from './format-answer';
import { MarkSeen } from './mark-seen';

/**
 * One candidate's application: contact details, stage, the answers to the
 * form version they saw, the Ratings, and the activity timeline with a note composer. A
 * Server Component, rendered inside the sheet on the candidate's route (candidates/[applicationId]).
 * Everything comes from the one read, the job's stages and the viewer's role included.
 *
 * Over the company overview (`overOverview`) the header also names the job, and the read is not cached
 * (`readApplication`).
 */
export async function CandidateDetail({
  companySlug,
  jobSlug,
  applicationId,
  overOverview = false,
}: {
  companySlug: string;
  jobSlug: string;
  applicationId: string;
  overOverview?: boolean;
}) {
  const read = overOverview ? readApplication : getApplication;
  const application = await read(companySlug, jobSlug, applicationId);

  if (!application) {
    return (
      <>
        {/* Nothing is left to see of them, so they leave the overview's list as if opened. */}
        {overOverview && <MarkSeen companySlug={companySlug} jobSlug={jobSlug} applicationId={applicationId} />}
        <SheetHeader>
          <SheetTitle>Candidate not found</SheetTitle>
          <SheetDescription>This application doesn&apos;t exist or isn&apos;t part of this job.</SheetDescription>
        </SheetHeader>
      </>
    );
  }

  const { candidate, stage, fields, cvMode, answers, files, autoRejectedBy } = application;
  const cv = files.find((file) => file.purpose === 'cv');
  // Stored reasons (text), so a renamed question or an edited rule never changes what is shown.
  const screening = screeningDisplay(application.events, application.flags);

  return (
    <>
      <MarkSeen companySlug={companySlug} jobSlug={jobSlug} applicationId={application.id} />
      <SheetHeader className="gap-3 border-b pr-14">
        <div className="flex flex-col gap-1">
          <SheetTitle className="text-lg">{candidate.name}</SheetTitle>
          {overOverview && (
            <CandidateJobLink companySlug={companySlug} jobSlug={jobSlug} jobTitle={application.jobTitle} />
          )}
          <SheetDescription>
            Applied <LocalDate iso={application.submittedAt} />
            {application.source && <> via {application.source}</>}
          </SheetDescription>
        </div>
        {/* Interviewers get no move control. */}
        {canMoveApplications(application.viewerRole) ? (
          // Shows the stage as well as moving it.
          <CandidateMove
            companySlug={companySlug}
            jobSlug={jobSlug}
            applicationId={application.id}
            stageId={stage.id}
            status={application.status}
            stages={application.stages}
          />
        ) : (
          <CandidateStageBadges stageName={stage.name} status={application.status} />
        )}
      </SheetHeader>

      <div className="flex flex-col gap-6 p-4">
        {autoRejectedBy && (
          <Alert>
            <BanIcon />
            <AlertTitle>Rejected automatically</AlertTitle>
            <AlertDescription>
              {screening.rejected.length > 0 ? (
                <ul className="flex list-disc flex-col gap-1 pl-4">
                  {screening.rejected.map((rule, index) => (
                    <ScreeningReason key={rule.ruleId ?? index} rule={rule} />
                  ))}
                </ul>
              ) : (
                'Their answers matched a screening rule.'
              )}
            </AlertDescription>
          </Alert>
        )}

        {screening.flagged.length > 0 && (
          <Alert variant="warning">
            <FlagIcon />
            <AlertTitle>{flagMarkerLabel(screening.flagged.length)}</AlertTitle>
            <AlertDescription>
              <ul className="flex list-disc flex-col gap-1 pl-4">
                {screening.flagged.map((rule, index) => (
                  <ScreeningReason key={rule.ruleId ?? index} rule={rule} />
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <section aria-labelledby="candidate-contact" className="flex flex-col gap-3">
          <h3 id="candidate-contact" className="text-sm font-medium">
            Contact
          </h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="min-w-0 truncate">
              <a href={`mailto:${candidate.email}`} className="underline-offset-4 hover:underline">
                {candidate.email}
              </a>
            </dd>
            <dt className="text-muted-foreground">Phone</dt>
            <dd>
              <a href={`tel:${candidate.phone.replace(/[^+\d]/g, '')}`} className="underline-offset-4 hover:underline">
                {candidate.phone}
              </a>
            </dd>
          </dl>
        </section>

        {/* A form that never asked for a CV (`cvMode` off) can't have one: show no CV section at all. */}
        {(cv || cvMode !== 'off') && (
          <section aria-labelledby="candidate-cv" className="flex flex-col gap-3">
            <h3 id="candidate-cv" className="text-sm font-medium">
              CV
            </h3>
            {cv ? (
              <CandidateFile file={cv} companySlug={companySlug} jobSlug={jobSlug} applicationId={application.id} />
            ) : (
              <p className="text-muted-foreground italic">No CV attached.</p>
            )}
          </section>
        )}

        <CandidateRequirements
          cvState={application.cvState}
          check={application.requirementCheck}
          embeddingMatch={application.embeddingMatch}
        />

        <section aria-labelledby="candidate-answers" className="flex flex-col gap-3">
          <h3 id="candidate-answers" className="text-sm font-medium">
            Answers
          </h3>
          {fields.length === 0 ? (
            <p className="text-muted-foreground">The form only asked for contact details.</p>
          ) : (
            <dl className="flex flex-col gap-4">
              {fields.map((field) => {
                const answer = formatAnswer(field, answers[field.key]);
                // A file question's answer is the id of a file, shown as the file itself.
                const fileId = field.type === 'file' ? answers[field.key] : undefined;
                const file =
                  typeof fileId === 'string'
                    ? files.find((f) => f.id === fileId && f.purpose === 'answer' && f.fieldKey === field.key)
                    : undefined;
                return (
                  <div key={field.key} className="flex flex-col gap-1">
                    <dt className="flex flex-wrap items-center gap-2 font-medium">
                      {field.label}
                      {autoRejectedBy?.questionKeys.includes(field.key) && <Badge variant="destructive">Auto-reject</Badge>}
                    </dt>
                    <dd className="text-muted-foreground">
                      {field.type === 'file' ? (
                        file ? (
                          <CandidateFile
                            file={file}
                            companySlug={companySlug}
                            jobSlug={jobSlug}
                            applicationId={application.id}
                          />
                        ) : typeof fileId !== 'string' ? (
                          <span className="italic">No answer</span>
                        ) : (
                          <span className="italic">This file is no longer available.</span>
                        )
                      ) : (
                        <CandidateAnswer answer={answer} />
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </section>

        <CandidateRatings
          companySlug={companySlug}
          jobSlug={jobSlug}
          applicationId={application.id}
          currentUserId={application.viewerId}
          jobCriteria={application.ratingCriteria}
          ratings={application.ratings}
          summary={application.ratingSummary}
        />

        <CandidateActivity
          companySlug={companySlug}
          jobSlug={jobSlug}
          applicationId={application.id}
          items={toActivityItems(application.events, application.notes, application.ratings)}
        />
      </div>
    </>
  );
}

function ScreeningReason({ rule }: { rule: ShownRule }) {
  return <li>{ruleReasonText(rule)}</li>;
}

/** Fixed sizes only: no Math.random() in anything prerendered. */
export function CandidateDetailSkeleton() {
  return (
    <>
      <SheetHeader className="gap-3 border-b">
        <SheetTitle className="sr-only">Loading candidate</SheetTitle>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-32" />
      </SheetHeader>
      <div className="flex flex-col gap-6 p-4" aria-busy="true" aria-hidden="true">
        {/* Contact, Answers and Ratings: a heading, then label/value pairs. */}
        {[2, 3, 2].map((rows, section) => (
          <div key={section} className="flex flex-col gap-3">
            <Skeleton className="h-4 w-24" />
            {Array.from({ length: rows }, (_, row) => (
              <div key={row} className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
