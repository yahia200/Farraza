'use client';

import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button';
import { unstable_rethrow } from 'next/navigation';
import { useTransition } from 'react';
import { markAllApplicationsSeen, type MarkAllSeenResult } from '@/app/actions/overview';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';

/** Empties the signed-in Member's New applications; the page it is on re-renders with the result. */
export function MarkAllSeenButton({ companySlug }: { companySlug: string }) {
  const [pending, startTransition] = useTransition();

  function markAll() {
    startTransition(async () => {
      let result: MarkAllSeenResult;
      try {
        result = await markAllApplicationsSeen(companySlug);
      } catch (error) {
        unstable_rethrow(error); // a redirect to sign-in must not be swallowed
        // The action returns API failures, but a dropped connection or a server error still throws.
        result = { formError: 'Check your connection and try again.' };
      }
      if (result.formError) {
        toast.add({ type: 'error', title: "Couldn't mark them as seen", description: result.formError });
      }
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={markAll}
      // Animate UI's press scale. `transition-colors` replaces the variant's `transition-all`, which
      // would also ease the transform Motion is already animating.
      render={<AnimateButton />}
      className="transition-colors"
    >
      {pending && <Spinner data-icon="inline-start" />}
      Mark all as seen
    </Button>
  );
}
