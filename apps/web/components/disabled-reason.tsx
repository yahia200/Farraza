'use client';

import { cn } from 'cn';
import { useId } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/**
 * Shows why a button is disabled in a tooltip. A disabled button gets no hover
 * or focus, so a wrapping span is the tooltip's trigger and takes both.
 * `children` receives the id of a screen-reader copy of the reason, for the
 * button's `aria-describedby`.
 *
 * With no `reason` the tooltip is off and the span is inert. The span stays, so
 * the button isn't remounted (and doesn't lose focus) when the reason changes.
 * Tooltips don't open on touch screens (Base UI, tooltip.md), so phones see only
 * the disabled button.
 */
export function DisabledReason({
  reason,
  children,
}: {
  reason: string | undefined;
  children: (describedBy: string | undefined) => React.ReactNode;
}) {
  const id = useId();
  const describedBy = reason ? id : undefined;

  return (
    <Tooltip disabled={!reason}>
      <TooltipTrigger
        render={<span />}
        tabIndex={reason ? 0 : undefined}
        aria-describedby={describedBy}
        // A click on the disabled button must not dismiss the answer to "why?".
        closeOnClick={false}
        className={cn(
          'inline-flex rounded-4xl outline-none focus-visible:ring-3 focus-visible:ring-ring/30',
          reason && 'cursor-not-allowed',
        )}
      >
        {children(describedBy)}
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
      {reason && (
        <span id={id} className="sr-only">
          {reason}
        </span>
      )}
    </Tooltip>
  );
}
