'use client';

import { unstable_rethrow } from 'next/navigation';
import { useTransition } from 'react';
import { openJob, type JobStatusResult } from '@/app/actions/jobs';
import { CloseJobButton } from '@/components/dashboard/jobs/close-job-button';
import { DisabledReason } from '@/components/disabled-reason';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import type { JobStatus } from '@/lib/dal';

/**
 * Open / Reopen / Close for a job. Opening needs a published application form
 * (the API answers 409 otherwise), so until there is one the button is disabled
 * and its tooltip says why.
 */
export function JobStatusActions({
  companySlug,
  jobSlug,
  status,
  hasPublishedForm,
}: {
  companySlug: string;
  jobSlug: string;
  status: JobStatus;
  hasPublishedForm: boolean;
}) {
  const [pending, startTransition] = useTransition();

  function open(success: string) {
    startTransition(async () => {
      let result: JobStatusResult;
      try {
        result = await openJob(companySlug, jobSlug);
      } catch (error) {
        unstable_rethrow(error); // a redirect to sign-in must not be swallowed
        // The action returns API failures, but a dropped connection or a server error still throws.
        result = { formError: 'Check your connection and try again.' };
      }
      if (result.ok) {
        toast.add({ type: 'success', title: success });
      } else {
        toast.add({ type: 'error', title: "Couldn't change the job's status", description: result.formError });
      }
    });
  }

  if (status === 'open') {
    return <CloseJobButton companySlug={companySlug} jobSlug={jobSlug} />;
  }

  return (
    <DisabledReason reason={hasPublishedForm ? undefined : 'Publish the application form first.'}>
      {(describedBy) => (
        <Button
          onClick={() => open(status === 'closed' ? 'Job reopened' : 'Job opened')}
          disabled={pending || !hasPublishedForm}
          aria-describedby={describedBy}
        >
          {pending && <Spinner data-icon="inline-start" />}
          {status === 'closed' ? 'Reopen job' : 'Open job'}
        </Button>
      )}
    </DisabledReason>
  );
}
