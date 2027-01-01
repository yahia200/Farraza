'use client';

import { useState, type ReactNode } from 'react';
import { useParams, useRouter, useSearchParams, useSelectedLayoutSegment } from 'next/navigation';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { candidatesHref, candidatesPath } from './candidates-href';
import { useCandidatesView } from './use-candidates-view';

/**
 * The candidate detail panel (shadcn Sheet on Base UI Dialog), rendered by the
 * Candidates layout around its child route. It's open while that child is a
 * candidate (candidates/[applicationId]), so a candidate can be linked to and
 * the server renders their details (CandidateDetail)
 * (node_modules/next/dist/docs/app/api-reference/functions/use-selected-layout-segment.md).
 *
 * Closing: the sheet animates out first, and only then does the URL go back to
 * the list (`onOpenChangeComplete`, @base-ui/react dialog/root/DialogRoot.d.ts).
 * Navigating first would empty the panel while it's still sliding away.
 */
export function CandidateSheet({ children }: { children: ReactNode }) {
  const router = useRouter();
  const open = useSelectedLayoutSegment() !== null;
  const { companySlug, jobSlug } = useParams<{ companySlug: string; jobSlug: string }>();
  const closeHref = candidatesHref(candidatesPath(companySlug, jobSlug), {
    view: useCandidatesView(),
    params: useSearchParams(),
  });
  const [dismissed, setDismissed] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Opening again (from the URL) shows the sheet again. Adjusting state when a
  // value changes, during render: https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  if (open !== wasOpen) {
    setWasOpen(open);
    setDismissed(false);
  }

  return (
    <Sheet
      open={open && !dismissed}
      onOpenChange={(next) => {
        if (!next) setDismissed(true);
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen && open) router.push(closeHref, { scroll: false });
      }}
    >
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg data-[side=right]:sm:max-w-lg">{children}</SheetContent>
    </Sheet>
  );
}
