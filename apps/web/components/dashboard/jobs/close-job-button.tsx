'use client';

import { unstable_rethrow } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button';
import { closeJob, type JobStatusResult } from '@/app/actions/jobs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';

/** "Close job" for an open Job: the button and its confirmation dialog. */
export function CloseJobButton({
  companySlug,
  jobSlug,
  jobTitle,
  size,
}: {
  companySlug: string;
  jobSlug: string;
  /** For a list, where the button must say which Job it closes. */
  jobTitle?: string;
  size?: 'sm';
}) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);

  function close() {
    startTransition(async () => {
      let result: JobStatusResult;
      try {
        result = await closeJob(companySlug, jobSlug);
      } catch (error) {
        unstable_rethrow(error); // a redirect to sign-in must not be swallowed
        // The action returns API failures, but a dropped connection or a server error still throws.
        result = { formError: 'Check your connection and try again.' };
      }
      setConfirming(false);
      if (result.ok) {
        toast.add({ type: 'success', title: 'Job closed' });
      } else {
        toast.add({ type: 'error', title: "Couldn't change the job's status", description: result.formError });
      }
    });
  }

  return (
    <>
      <Button
        variant="destructive"
        size={size}
        onClick={() => setConfirming(true)}
        // Animate UI's press scale. `transition-colors` replaces the variant's `transition-all`, which
        // would also ease the transform Motion is already animating.
        render={<AnimateButton />}
        className="transition-colors"
      >
        Close job
        {jobTitle && <span className="sr-only">: {jobTitle}</span>}
      </Button>
      <AlertDialog open={confirming} onOpenChange={(open) => !pending && setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">
              {jobTitle ? `Close “${jobTitle}”?` : 'Close this job?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Its public page stops taking applications. Candidates you already have stay in the pipeline, and you can
              reopen it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            {/* AlertDialogAction is a plain Button: the dialog stays open while closing. */}
            <AlertDialogAction onClick={close} disabled={pending} variant="destructive">
              {pending && <Spinner data-icon="inline-start" />}
              Close job
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
