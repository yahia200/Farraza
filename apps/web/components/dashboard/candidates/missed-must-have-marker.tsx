'use client';

import { SearchXIcon } from 'lucide-react';
import { missedMustHaveLabel } from '@repo/shared';
import { cn } from '@/lib/utils';
import { IconMarker, TooltipMarker } from './tooltip-marker';

const COLORS = 'border-rose-600/40 bg-rose-100 text-rose-900 dark:border-rose-400/40 dark:bg-rose-950 dark:text-rose-200';

/**
 * The marker for an Application whose CV text missed a must-have Requirement (keyword match). It is
 * deliberately unlike the Screening-rule `FlagMarker`: a different icon (a magnifier with a cross, not
 * a flag), different words ("Missing must-have", not "Flagged") and a rose rather than an amber
 * colour, so a reviewer can tell a CV miss from an answer flag at a glance. The words carry the
 * meaning, not the colour alone.
 *
 * With `missed`, the texts of those Requirements, it is a `TooltipMarker` that lists them: a button, so it
 * must be a sibling of the board card's link, never inside it. Without, it is plain text: the sheet lists
 * every Requirement right below it, which is also the route on touch.
 * With `iconOnly` (the candidates table) it is the icon alone, always a button, with the words and the
 * missed Requirements in its tooltip.
 * Render it only when `missedMustHave` is true; an unreadable or failed CV never has it.
 */
export function MissedMustHaveMarker({ missed = [], iconOnly = false }: { missed?: string[]; iconOnly?: boolean }) {
  const reasons = missed.map((text, index) => ({ key: index, text }));
  if (iconOnly) {
    return (
      <IconMarker
        label={missed.length > 0 ? missedMustHaveLabel(missed) : 'Missing must-have'}
        icon={SearchXIcon}
        word="Missing must-have"
        reasons={reasons}
        className="text-rose-700 dark:text-rose-400"
      />
    );
  }
  if (missed.length > 0) {
    return (
      <TooltipMarker
        label={missedMustHaveLabel(missed)}
        icon={SearchXIcon}
        word="Missing must-have"
        reasons={reasons}
        className={COLORS}
      />
    );
  }
  return (
    <span className={cn('inline-flex w-fit items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium', COLORS)}>
      <SearchXIcon className="size-3" aria-hidden="true" />
      Missing must-have
    </span>
  );
}
