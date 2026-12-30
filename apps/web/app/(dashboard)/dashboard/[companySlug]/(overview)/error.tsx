'use client';

import type { ErrorInfo } from 'next/error';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { LOAD_FAILED_TEXT, TryAgainButton } from '@/components/page-load-failed';
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

/**
 * A candidate that couldn't be loaded, inside the sheet: an `error.tsx` never catches the layout beside
 * it (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md), so the lists stay and
 * Previous and Next go on. A failed read of the lists themselves ends in `(dashboard)/error.tsx`.
 */
export default function CandidateLoadFailed({ retry }: ErrorInfo) {
  return (
    <Fade role="alert">
      <SheetHeader className="items-start gap-3">
        <SheetTitle>We couldn&apos;t load this candidate</SheetTitle>
        <SheetDescription>{LOAD_FAILED_TEXT}</SheetDescription>
        <TryAgainButton retry={retry} />
      </SheetHeader>
    </Fade>
  );
}
