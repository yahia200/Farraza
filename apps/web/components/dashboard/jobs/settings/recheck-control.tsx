'use client';

import { afterBatch, recheckButton, startRun, type RecheckBatchResult, type RecheckState } from '@repo/shared';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RefreshCwIcon } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { getRecheckCount, refreshCandidates, runRecheckBatch, type RecheckCountResult } from '@/app/actions/jobs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const NO_CONNECTION = { ok: false, message: 'Check your connection and try again.' } as const;

/**
 * A break between two batches. Next.js shows what a Server Action changed only when no other one is waiting
 * (`node_modules/next/dist/client/components/app-router-instance.js`), so without it a Save on this page would
 * look unfinished until the whole run is over.
 */
const BREAK_MS = 300;

/** One stay on the page: from when it is shown until it is left or hidden. */
interface Visit {
  left: boolean;
  running: boolean;
  /** A run failed and may have stored results that the candidate pages don't show yet. */
  outdated: boolean;
}

/**
 * Drops the cached board, table and sheet, which never revalidate otherwise, so that new results show. It also
 * renders the page on screen again.
 */
function showNewResults() {
  void refreshCandidates().catch(() => {});
}

/**
 * The Requirements heading with the Re-check control right after it. `children` is that heading and
 * `description` the line below it; the progress bar and errors go under both. The button is an icon
 * only: its tooltip holds the name, what it does, and why it is disabled (`recheckButton` in
 * `@repo/shared`, `recheck-progress.ts`, tested).
 *
 * The page itself drives a run (ADR-0010): `start` asks for one batch after the other through a Server
 * Action, and `afterBatch` says whether to ask again. So a run ends when the page is left, and the next
 * click continues with what is left. A failed request ends it too, with the message and "Check again".
 *
 * Saving the Requirements during a run doesn't end it: the API starts over on the new version. That is why
 * the page passes `requirementsVersion` instead of using it as this control's `key`.
 */
export function RecheckControl({
  companySlug,
  jobSlug,
  requirementsVersion,
  description,
  children,
}: {
  companySlug: string;
  jobSlug: string;
  requirementsVersion: number;
  description: React.ReactNode;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<RecheckState>(null);
  const [error, setError] = useState<string | undefined>();
  const reduceMotion = useReducedMotion();
  const helpId = useId();
  const visit = useRef<Visit | null>(null);

  const readCount = useCallback(async () => {
    const mine = visit.current;
    // A run in progress ends with a new count of its own.
    if (!mine || mine.running) return;
    const result = await getRecheckCount(companySlug, jobSlug).catch((): RecheckCountResult => NO_CONNECTION);
    if (mine.left || mine.running) return;
    setState(result.ok ? { state: 'idle', ...result.count } : null);
    setError(result.ok ? undefined : result.message);
    if (result.ok && mine.outdated) {
      mine.outdated = false;
      showNewResults();
    }
  }, [companySlug, jobSlug]);

  // Next.js keeps a page that was left mounted but hidden, and runs its Effects again on return
  // (docs/app/guides/preserving-ui-state.md), so this ends a run in both cases.
  useEffect(() => {
    const mine: Visit = { left: false, running: false, outdated: false };
    visit.current = mine;
    return () => {
      mine.left = true;
      if (mine.outdated) showNewResults();
    };
  }, []);

  // After the Effect above, which makes the visit this one reads.
  useEffect(() => {
    void readCount();
  }, [readCount, requirementsVersion]);

  // Reset as the page is hidden, so that it doesn't come back with the progress of a run that ended.
  useLayoutEffect(
    () => () => {
      setState(null);
      setError(undefined);
    },
    [],
  );

  const button = recheckButton(state);

  async function start() {
    const mine = visit.current;
    if (!mine || mine.running || state?.state !== 'idle' || button.disabled) return;
    mine.running = true;
    setError(undefined);
    let run = startRun(state);
    setState(run);
    for (;;) {
      const { after, version } = run;
      const result = await runRecheckBatch(companySlug, jobSlug, { after, version }).catch(
        (): RecheckBatchResult => NO_CONNECTION,
      );
      if (mine.left) break;
      const step = afterBatch(run, result);
      setState(step.state);
      if (step.next === 'ask') {
        run = step.state;
        await new Promise((resolve) => setTimeout(resolve, BREAK_MS));
        if (mine.left) break;
        continue;
      }
      if (step.next === 'failed') {
        // Not refreshed now: while the API is down, that would replace this page, and any unsaved edit on
        // it, with the error page. "Check again" does it, or leaving.
        setError(step.error);
        mine.running = false;
        mine.outdated = true;
        return;
      }
      if (step.next === 'finished') toast.add({ type: 'success', title: 'Re-check finished' });
      break;
    }
    mine.running = false;
    mine.outdated = false;
    // After leaving too: the batch that was under way has stored its results by now.
    showNewResults();
  }

  const iconMotion = reduceMotion
    ? {}
    : {
        // Animate UI's panel timings: in 300 ms, out 150 ms, a 12 px shift, `ease.out` (dist/utils/motion).
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const } },
        exit: { opacity: 0, y: -12, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] as const } },
      };

  return (
    <div className="flex flex-col gap-2" data-recheck-state={button.running ? 'running' : 'idle'}>
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          {children}
          {/* -my-1 keeps the 32px button from making the 24px heading line taller than the other sections'. */}
          <div className="-my-1 shrink-0">
            <Tooltip>
              {/* The span is the trigger because a disabled button gets no hover or focus (as in `DisabledReason`). */}
              <TooltipTrigger
                render={<span />}
                tabIndex={button.disabled ? 0 : undefined}
                aria-describedby={button.disabled ? helpId : undefined}
                // A click on the button must not dismiss what it just asked for.
                closeOnClick={false}
                className="inline-flex rounded-4xl outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
              >
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={button.disabled}
                  onClick={() => void start()}
                  aria-label={button.label}
                  aria-describedby={helpId}
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      // The icon swaps only between idle and running.
                      key={button.running ? 'running' : 'idle'}
                      {...iconMotion}
                      className="flex"
                    >
                      {button.running ? <Spinner /> : <RefreshCwIcon />}
                    </motion.span>
                  </AnimatePresence>
                </Button>
              </TooltipTrigger>
              <TooltipContent className="flex-col items-start gap-0.5">
                <span className="font-medium tabular-nums">{button.label}</span>
                <span>{button.help}</span>
                {button.reason && <span>{button.reason}</span>}
              </TooltipContent>
              <span id={helpId} className="sr-only">
                {button.help} {button.reason}
              </span>
            </Tooltip>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {state?.state === 'running' && (
        <Progress
          value={state.processed}
          max={Math.max(state.total, 1)}
          aria-label="Re-check progress"
        />
      )}
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="flex flex-wrap items-center gap-2">
            {error}
            <Button variant="ghost" size="sm" onClick={() => void readCount()}>
              Check again
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
