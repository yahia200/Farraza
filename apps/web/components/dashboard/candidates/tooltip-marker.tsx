'use client';

import type { LucideIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/**
 * The shell the Screening-rule and missed must-have markers share: an icon and a word (not colour alone), with the count
 * above one. Hover or keyboard focus opens a tooltip with each reason; touch gets no tooltip (Base
 * UI turns tooltips off there). `label` is the accessible name, so what is seen is hidden from
 * assistive technology. `className` gives the colours.
 *
 * It is a button of its own, so it must never sit inside a link.
 */
export function TooltipMarker({
  label,
  icon: Icon,
  word,
  reasons,
  className,
}: {
  label: string;
  icon: LucideIcon;
  word: string;
  reasons: { key: string | number; text: string }[];
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        className={cn(
          'inline-flex w-fit items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/30',
          className,
        )}
      >
        <Icon className="size-3" aria-hidden="true" />
        <span aria-hidden="true">
          {word}
          {reasons.length > 1 && ` (${reasons.length})`}
        </span>
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start">
        {reasons.map(({ key, text }) => (
          <span key={key}>{text}</span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * A marker as its icon alone, for the candidates table. The tooltip starts with the word that
 * `TooltipMarker` shows beside its icon, then the reasons. `className` gives the icon's colour.
 *
 * It is a button of its own, so it must never sit inside a link.
 */
export function IconMarker({
  label,
  icon: Icon,
  word,
  reasons,
  className,
}: {
  label: string;
  icon: LucideIcon;
  word: string;
  reasons: { key: string | number; text: string }[];
  className: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        // Pressing it must not dismiss its explanation.
        closeOnClick={false}
        className={cn(
          'inline-flex size-6 items-center justify-center rounded-md transition-colors outline-none hover:bg-current/10 focus-visible:ring-3 focus-visible:ring-ring/30',
          className,
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start">
        <span className="font-medium">{word}</span>
        {reasons.map(({ key, text }) => (
          <span key={key}>{text}</span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}
