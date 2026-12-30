'use client';

import {
  matchRankHeaderTexts,
  matchRankText,
  notRankedText,
  type NotRankedReason,
  type RequirementTotals,
} from '@repo/shared';
import type { Column } from '@tanstack/react-table';
import { type ReactNode, useId } from 'react';
import { DataTableSortButton } from '@/components/data-table/data-table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { MatchRank } from '@/lib/dal';
import { cn } from '@/lib/utils';
import type { CandidateRow, CandidatesTableFeatures } from './data-table-features';

/**
 * The Match rank column's header: the sort button, and a tooltip that calls the rank a guide and says
 * when a Re-check is needed. A button can't contain another button, so the trigger is a span, as in the
 * Highlighted question columns. Here the span is around the sort button and not inside it, because this
 * text is nowhere else on screen: the button's focus reaches the span, so the tooltip opens for the
 * keyboard too.
 */
export function MatchRankHeader({
  column,
  needsRecheck,
  canRecheck,
}: {
  column: Column<CandidatesTableFeatures, CandidateRow, number | undefined>;
  needsRecheck: boolean;
  canRecheck: boolean;
}) {
  const id = useId();
  const texts = matchRankHeaderTexts({ needsRecheck, canRecheck });

  return (
    <Tooltip>
      <TooltipTrigger render={<span />} className="inline-flex">
        <DataTableSortButton column={column} aria-describedby={id}>
          Match rank
        </DataTableSortButton>
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start">
        {texts.map((text) => (
          <span key={text}>{text}</span>
        ))}
      </TooltipContent>
      {/* `hidden`, not `sr-only`: it still describes the button, but isn't read out as part of the column's name in every row. */}
      <span id={id} hidden>
        {texts.join(' ')}
      </span>
    </Tooltip>
  );
}

/**
 * An Application's Match rank in the table: the number, with what it matched in a tooltip, or "–" (read
 * out as "Not ranked") with why there is none. No tooltip on a number when no Requirement has keywords.
 */
export function MatchRankLabel({
  matchRank,
  notRankedReason,
  totals,
  canRecheck,
}: {
  matchRank: MatchRank | null;
  notRankedReason: NotRankedReason | null;
  totals: RequirementTotals;
  canRecheck: boolean;
}) {
  if (matchRank) {
    return (
      <ExplainedRank text={matchRankText(matchRank, totals)} className="tabular-nums">
        {matchRank.rank}
      </ExplainedRank>
    );
  }
  return (
    <ExplainedRank
      text={notRankedReason && notRankedText(notRankedReason, { canRecheck })}
      className="text-muted-foreground"
    >
      <span aria-hidden="true">–</span>
      <span className="sr-only">Not ranked</span>
    </ExplainedRank>
  );
}

/**
 * What the column shows, with `text` in a tooltip that opens on hover and keyboard focus (touch gets
 * none) and is read out as its description. Without a text it is plain text and not a button.
 */
function ExplainedRank({ text, className, children }: { text: string | null; className: string; children: ReactNode }) {
  const id = useId();
  if (text === null) return <span className={className}>{children}</span>;

  return (
    <Tooltip>
      <TooltipTrigger
        aria-describedby={id}
        // Pressing it must not dismiss its explanation.
        closeOnClick={false}
        className={cn('rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/30', className)}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
      <span id={id} className="sr-only">
        {text}
      </span>
    </Tooltip>
  );
}
