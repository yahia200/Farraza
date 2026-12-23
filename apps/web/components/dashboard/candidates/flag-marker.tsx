'use client';

import { FlagIcon } from 'lucide-react';
import { flagMarkerLabel, type ScreeningFlag } from '@repo/shared';
import { TooltipMarker } from '@/components/dashboard/candidates/tooltip-marker';
import { cn } from '@/lib/utils';

/**
 * The marker for an Application a flag Screening rule fired on: a flag icon and the word "Flagged",
 * named for assistive technology with the count, the reasons in a tooltip (`TooltipMarker`). The
 * candidate sheet lists every reason too, which is the route on touch. Renders nothing without flags.
 *
 * It is a button of its own, so on the board card it must be a sibling of the card's link, never
 * inside it. A click does nothing (the sheet is opened by the link).
 */
export function FlagMarker({ flags, className }: { flags: ScreeningFlag[]; className?: string }) {
  if (flags.length === 0) return null;
  return (
    <TooltipMarker
      label={flagMarkerLabel(flags.length)}
      icon={FlagIcon}
      word="Flagged"
      reasons={flags.map(({ ruleId, reason }) => ({ key: ruleId, text: reason }))}
      className={cn(
        'border-amber-600/40 bg-amber-100 text-amber-900 dark:border-amber-400/40 dark:bg-amber-950 dark:text-amber-200',
        className,
      )}
    />
  );
}
