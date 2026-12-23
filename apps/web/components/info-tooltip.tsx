'use client';

import { CircleQuestionMarkIcon } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/**
 * A "?" button beside a heading that shows its explanation in a tooltip, with a
 * screen-reader copy as the button's description. Tooltips don't open on touch
 * screens (Base UI, tooltip.md), so phones don't see the text.
 */
export function InfoTooltip({ label, children }: { label: string; children: string }) {
  const id = useId();

  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button type="button" variant="ghost" size="icon-xs" />}
        aria-label={label}
        aria-describedby={id}
        // Pressing "?" must not dismiss what it just asked for.
        closeOnClick={false}
      >
        <CircleQuestionMarkIcon className="text-muted-foreground" />
      </TooltipTrigger>
      <TooltipContent>{children}</TooltipContent>
      <span id={id} className="sr-only">
        {children}
      </span>
    </Tooltip>
  );
}
