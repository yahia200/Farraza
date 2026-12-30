'use client';

import Link from 'next/link';
import { compareHighlightSort, formatHighlight, highlightSortValue, type HighlightSortValue } from '@repo/shared';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTableSortButton } from '@/components/data-table/data-table';
import { LocalDate } from '@/components/local-time';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { BoardMatchRank, HighlightedQuestion } from '@/lib/dal';
import { AverageRatingLabel } from './average-rating-label';
import { candidatesHref } from './candidates-href';
import { ContactActions } from './contact-actions';
import type { CandidateRow, CandidatesTableFeatures } from './data-table-features';
import { FlagMarker } from './flag-marker';
import { MatchRankHeader, MatchRankLabel } from './match-rank';
import { MissedMustHaveMarker } from './missed-must-have-marker';
import { HighlightAnswer } from './highlight-answer';

const columnHelper = createColumnHelper<CandidatesTableFeatures, CandidateRow>();

const candidateColumn = columnHelper.accessor((row) => row.candidate.name, {
  id: 'candidate',
  header: ({ column }) => <DataTableSortButton column={column}>Candidate</DataTableSortButton>,
  sortFn: 'text',
  cell: ({ row, table }) => (
    <div className="flex items-center gap-3">
      <div className="flex flex-col">
        {/* Opens the detail sheet: the candidate's own route, shown over this table. */}
        <Link
          href={candidatesHref(table.options.meta!.basePath, { view: 'table', application: row.original.id })}
          scroll={false}
          className="font-medium underline-offset-4 hover:underline"
        >
          {row.original.candidate.name}
        </Link>
        <span className="text-xs text-muted-foreground">{row.original.candidate.email}</span>
      </div>
      <div className="flex">
        <FlagMarker flags={row.original.flags} iconOnly />
        {row.original.missedMustHave && <MissedMustHaveMarker missed={row.original.missedMustHaves} iconOnly />}
      </div>
    </div>
  ),
});

/**
 * The Match rank: 1 for the best, "–" for an Application that can't be ranked. The API works the ranks
 * out over the whole Job, so the stage filter doesn't change a number. The sort button starts
 * ascending, which is best first, and "–" stays last in both directions, as in the Rating column.
 */
function matchRankColumn(board: BoardMatchRank, canRecheck: boolean) {
  return columnHelper.accessor((row) => row.matchRank?.rank, {
    id: 'matchRank',
    header: ({ column }) => (
      <MatchRankHeader column={column} needsRecheck={board.needsRecheck} canRecheck={canRecheck} />
    ),
    sortFn: 'basic',
    sortUndefined: 'last',
    enableColumnFilter: false,
    cell: ({ row }) => (
      <MatchRankLabel
        matchRank={row.original.matchRank}
        notRankedReason={row.original.notRankedReason}
        totals={board}
        canRecheck={canRecheck}
      />
    ),
    meta: { className: 'w-px whitespace-nowrap' },
  });
}

const ratingColumn = columnHelper.accessor(
  // `undefined`, not `null`, for "no ratings": `sortUndefined` only looks for `undefined`
  // (table-core 9.2.8, createSortedRowModel.js), so these rows stay last in both directions.
  (row) => row.rating.average ?? undefined,
  {
    id: 'rating',
    header: ({ column }) => <DataTableSortButton column={column}>Rating</DataTableSortButton>,
    sortFn: 'basic',
    sortUndefined: 'last',
    enableColumnFilter: false,
    cell: ({ row }) => <AverageRatingLabel rating={row.original.rating} />,
    meta: { className: 'w-px whitespace-nowrap' },
  },
);

const contactColumn = columnHelper.display({
  id: 'contact',
  header: 'Contact',
  cell: ({ row }) => (
    <ContactActions
      name={row.original.candidate.name}
      email={row.original.candidate.email}
      phone={row.original.candidate.phone}
    />
  ),
  meta: { className: 'w-px' },
});

const stageColumn =columnHelper.accessor((row) => row.stage.position, {
  id: 'stage',
  header: ({ column }) => <DataTableSortButton column={column}>Stage</DataTableSortButton>,
  // Sorted and filtered by pipeline position, shown by name.
  sortFn: 'basic',
  filterFn: 'equals',
  cell: ({ row }) => row.original.stage.name,
  meta: { className: 'w-px whitespace-nowrap' },
});

const appliedColumn = columnHelper.accessor('submittedAt', {
  header: ({ column }) => <DataTableSortButton column={column}>Applied</DataTableSortButton>,
  // ISO dates sort correctly as text.
  sortFn: 'text',
  cell: ({ row }) => (
    <span className="text-muted-foreground">
      <LocalDate iso={row.original.submittedAt} />
    </span>
  ),
  meta: { className: 'w-px whitespace-nowrap' },
});

/** The most a Highlighted question's header and its answers take, however wide the screen is. */
const HIGHLIGHT_HEADER_MAX = 'max-w-80';
const HIGHLIGHT_ANSWER_MAX = 'max-w-96';

/**
 * One line of text that is cut with "…" and lets its column follow the screen. A table sizes a column
 * between its content's smallest and largest width; `truncate` makes both the full text, so such a
 * column can't shrink. A line that may break anywhere, clamped to one, can: down to 7rem, or to about
 * the text itself when that is shorter (`ch` is the width of a "0").
 */
function fluidText(text: string, maxWidth: string) {
  return {
    className: `line-clamp-1 text-left break-all whitespace-normal ${maxWidth}`,
    style: { minWidth: `min(7rem, ${text.length}ch)` },
  };
}

/**
 * One column for a Highlighted question: the Question's latest text as the
 * header (cut to one line, the full text in a tooltip and in the DOM), and each
 * Application's answer cut to one line, "—" when there is none. The full answer
 * is in the sheet. Sortable, not filterable. The cell shows the raw answer
 * through `formatHighlight`; the sort reads `highlightSortValue`, which is
 * `undefined` for no answer or an answer of another kind than the column holds
 * (the Question's type changed between form versions), so those rows stay last
 * in both directions, like the Rating column.
 */
function highlightColumn({ key, label, kind }: HighlightedQuestion) {
  return columnHelper.accessor((row) => highlightSortValue(row.highlights[key] ?? null, kind), {
    // Question keys are UUIDs, so this can't clash with the built-in ids.
    id: `highlight-${key}`,
    enableColumnFilter: false,
    sortUndefined: 'last',
    sortFn: (rowA, rowB, columnId) =>
      compareHighlightSort(rowA.getValue<HighlightSortValue>(columnId), rowB.getValue<HighlightSortValue>(columnId)),
    header: ({ column }) => (
      <DataTableSortButton column={column}>
        <Tooltip>
          {/*
            A span, not Base UI's default <button>: the sort button around it is the
            button, and a button can't contain one. The tooltip opens on hover only
            (a span in a button takes no focus of its own); keyboard and screen
            reader users get the full text from the span, which is only visually
            cut. Base UI disables tooltips on touch.
          */}
          <TooltipTrigger render={<span />} {...fluidText(label, HIGHLIGHT_HEADER_MAX)}>
            {label}
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      </DataTableSortButton>
    ),
    cell: ({ row }) => {
      const answer = row.original.highlights[key] ?? null;
      return (
        <span {...fluidText(answer ? formatHighlight(answer) : '—', HIGHLIGHT_ANSWER_MAX)}>
          <HighlightAnswer answer={answer} />
        </span>
      );
    },
  });
}

/**
 * The table's columns: Candidate, the Match rank (when the Job has Requirements), then one per
 * Highlighted question (in form order, as the API sends them), then Rating, Stage, Applied and the
 * Contact actions. The set varies per Job, so it is built from what the board says; the caller
 * memoizes it, because TanStack Table expects `columns` to stay the same
 * array between renders (table-core 9.2.8 `skills/core/SKILL.md`, "Essential
 * constraints").
 */
export function candidateColumns({
  highlightedQuestions,
  matchRank,
  canRecheck,
}: {
  highlightedQuestions: HighlightedQuestion[];
  matchRank: BoardMatchRank | null;
  canRecheck: boolean;
}) {
  return columnHelper.columns([
    candidateColumn,
    ...(matchRank ? [matchRankColumn(matchRank, canRecheck)] : []),
    ...highlightedQuestions.map(highlightColumn),
    ratingColumn,
    stageColumn,
    appliedColumn,
    contactColumn,
  ]);
}
