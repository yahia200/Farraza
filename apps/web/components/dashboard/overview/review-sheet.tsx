'use client';

import { useState, type ReactNode } from 'react';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from 'lucide-react';
import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import type { UnsavedWork } from '@/components/dashboard/candidates/candidate-sheet-host';
import { CaughtUp } from '@/components/dashboard/overview/caught-up';
import { useReview } from '@/components/dashboard/overview/overview-review';
import { DisabledReason } from '@/components/disabled-reason';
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
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';

/** Why Next is disabled on the last person of the list. */
const BLOCKED_REASONS = {
  new: "You haven't opened everyone before this one yet.",
  rating: "You haven't rated everyone in this list yet.",
};

function unsavedText(unsaved: ReadonlySet<UnsavedWork>) {
  if (unsaved.size > 1) return "Your note and your rating aren't saved yet.";
  return unsaved.has('note') ? "Your note isn't saved yet." : "Your rating isn't saved yet.";
}

/**
 * The candidate's sheet over the overview, with Previous and Next. `children` is the overview's page,
 * which renders only the candidate in the address (`CandidateDetail`). `CandidateSheet` is the one on
 * a Job's Candidates; this one is open while the address names someone.
 *
 * Closing works as there: the sheet slides away first and only then does the address change
 * (`onOpenChangeComplete`, @base-ui/react dialog/root/DialogRoot.d.ts), so it is not empty meanwhile.
 */
export function ReviewSheet({ children }: { children: ReactNode }) {
  const { open, caughtUp, count, unsaved, leave, close } = useReview();
  const openId = open?.id;
  const [dismissed, setDismissed] = useState(false);
  const [shownId, setShownId] = useState(openId);
  // Adjusted while rendering, as in CandidateSheet. Not from one person to the next: someone pressed Next
  // for can still arrive while the sheet slides away, and would bring it back.
  if (openId !== shownId) {
    setShownId(openId);
    if (!openId || !shownId) setDismissed(false);
  }
  // What the Member was doing when they were asked about unsaved work, kept while the dialog fades out.
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState({ text: '', goOn: () => {} });

  function askBefore(goOn: () => void) {
    if (unsaved.size === 0) {
      goOn();
      return;
    }
    setQuestion({ text: unsavedText(unsaved), goOn });
    setAsking(true);
  }

  function dismiss() {
    leave();
    setDismissed(true);
  }

  return (
    <Sheet
      open={open !== null && !dismissed}
      onOpenChange={(next) => {
        if (!next) askBefore(dismiss);
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen && open) close();
      }}
    >
      {/* data-toasts-left (components/ui/toast.tsx): bottom right, a toast would cover Next and Finish. */}
      <SheetContent data-toasts-left className="w-full gap-0 sm:max-w-lg data-[side=right]:sm:max-w-lg">
        {caughtUp ? (
          <CaughtUp count={count} />
        ) : (
          <>
            {/* The key empties the note, the rating and the scroll position for the next person: without
                it, a half-written note would be saved to the wrong one. */}
            <Fade key={openId} className="min-h-0 flex-1 overflow-y-auto scrollbar-none">
              {children}
            </Fade>
            {open && <ReviewBar askBefore={askBefore} />}
          </>
        )}
        {/* Inside the sheet, so that a press in it is not a press outside the sheet. */}
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
              <AlertDialogDescription>{question.text}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Stay</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  setAsking(false);
                  question.goOn();
                }}
              >
                Discard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Previous and Next, in place under the content that scrolls. `askBefore` runs what a button does, after
 * asking about unsaved work if there is any.
 */
function ReviewBar({ askBefore }: { askBefore: (goOn: () => void) => void }) {
  const { kind, step, onScreen, checking, goTo, finish } = useReview();
  const { previous, next } = step;
  // Until the last person is on screen they aren't seen yet, and the check at the end would find them.
  const notLoaded = next.kind === 'finish' && !onScreen;

  return (
    <div className="flex items-center justify-between gap-2 border-t p-4">
      <DisabledReason reason={previous === null ? 'This is the first one in the list.' : undefined}>
        {(describedBy) => (
          <BarButton
            variant="outline"
            disabled={previous === null}
            aria-describedby={describedBy}
            onClick={() => previous !== null && askBefore(() => goTo(previous))}
          >
            <ArrowLeftIcon data-icon="inline-start" />
            Previous
          </BarButton>
        )}
      </DisabledReason>
      <DisabledReason
        reason={next.kind === 'blocked' ? BLOCKED_REASONS[kind] : notLoaded ? "This candidate hasn't loaded yet." : undefined}
      >
        {(describedBy) =>
          next.kind === 'finish' ? (
            <BarButton disabled={checking || notLoaded} aria-describedby={describedBy} onClick={() => askBefore(finish)}>
              {checking ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
              Finish
            </BarButton>
          ) : (
            <BarButton
              disabled={next.kind === 'blocked'}
              aria-describedby={describedBy}
              onClick={() => next.kind === 'next' && askBefore(() => goTo(next.id))}
            >
              Next
              <ArrowRightIcon data-icon="inline-end" />
            </BarButton>
          )
        }
      </DisabledReason>
    </div>
  );
}

/** A button with Animate UI's press scale, as `MarkAllSeenButton`. */
function BarButton(props: Omit<React.ComponentProps<typeof Button>, 'className' | 'render'>) {
  return <Button type="button" render={<AnimateButton />} className="transition-colors" {...props} />;
}
