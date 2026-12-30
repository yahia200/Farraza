'use client';

import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button';
import { useTransition } from 'react';
import { useMarkAllSeen } from '@/components/dashboard/overview/overview-review';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';

/** Empties the signed-in Member's New applications, without reading the rest of the overview again. */
export function MarkAllSeenButton() {
  const markAllSeen = useMarkAllSeen();
  const [pending, startTransition] = useTransition();

  function markAll() {
    startTransition(async () => {
      const { formError } = await markAllSeen();
      if (formError) {
        toast.add({ type: 'error', title: "Couldn't mark them as seen", description: formError });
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
