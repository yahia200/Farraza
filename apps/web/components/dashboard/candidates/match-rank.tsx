'use client';

import { matchRankHeaderTexts, matchRankText, type RequirementTotals } from '@repo/shared';
import type { Column } from '@tanstack/react-table';
import { useId } from 'react';
import { DataTableSortButton } from '@/components/data-table/data-table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { MatchRank } from '@/lib/dal';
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
 * An Application's Match rank in the table: the number, with what it matched in a tooltip that opens on
 * hover and keyboard focus (touch gets none). No tooltip when no Requirement has keywords. Without a
 * rank it shows "–", read out as "Not ranked"; the header explains the one case a Member can act on.
 */
export function MatchRankLabel({ matchRank, totals }: { matchRank: MatchRank | null; totals: RequirementTotals }) {
  const id = useId();
  if (!matchRank) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">Not ranked</span>
      </span>
    );
  }

  const text = matchRankText(matchRank, totals);
  if (text === null) return <span className="tabular-nums">{matchRank.rank}</span>;

  return (
    <Tooltip>
      <TooltipTrigger
        aria-describedby={id}
        // Pressing the number must not dismiss its explanation.
        closeOnClick={false}
        className="rounded-md tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        {matchRank.rank}
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
      <span id={id} className="sr-only">
        {text}
      </span>
    </Tooltip>
  );
}
