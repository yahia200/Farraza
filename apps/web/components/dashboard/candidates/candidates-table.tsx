'use client';

import { useMemo } from 'react';
import type { ApplicationStatus } from '@repo/shared';
import { useTable } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import type { BoardMatchRank, HighlightedQuestion } from '@/lib/dal';
import { candidateColumns } from './columns';
import { candidatesTableFeatures, type CandidateRow, type CandidatesTableMeta } from './data-table-features';

/** The table opens newest first. */
const DEFAULT_SORTING = [{ id: 'submittedAt', desc: true }];

/**
 * A quiet tint over the whole row, for the statuses worth spotting while scanning. Never the only sign:
 * the Stage column says it in words. Each tint also replaces the row's grey hover and open-popup
 * backgrounds (components/ui/table.tsx, `TableRow`), which would hide it.
 */
const STATUS_ROW_TINTS: Partial<Record<ApplicationStatus, string>> = {
  // At most 8% in the light theme: at 10% the muted text on it drops below 4.5:1.
  rejected: 'bg-destructive/5 hover:bg-destructive/8 has-aria-expanded:bg-destructive/8',
  hired: 'bg-success/5 hover:bg-success/8 has-aria-expanded:bg-success/8',
};

/**
 * A job's candidates in the shared <DataTable>, narrowed to the stage chosen in StageFilter. After
 * Candidate comes the Match rank, when the Job has Requirements, then a column for each of the Job's
 * Highlighted questions.
 */
export function CandidatesTable({
  data,
  stagePosition,
  highlightedQuestions,
  matchRank,
  canRecheck,
  meta,
}: {
  data: CandidateRow[];
  /** The position of the one stage to show; undefined shows them all. */
  stagePosition: number | undefined;
  highlightedQuestions: HighlightedQuestion[];
  /** Null when the Job has no Requirements: the table then has no Match rank column. */
  matchRank: BoardMatchRank | null;
  /** Whether the viewer may run a Re-check, which the Match rank's header then suggests when one is needed. */
  canRecheck: boolean;
  meta: CandidatesTableMeta;
}) {
  // Rebuilt only when what the columns show changes: TanStack Table expects
  // the same `columns` array between renders (table-core skills/core/SKILL.md).
  const columns = useMemo(
    () => candidateColumns({ highlightedQuestions, matchRank, canRecheck }),
    [highlightedQuestions, matchRank, canRecheck],
  );
  // Controlled: CandidatesViews owns the choice, because its Select is drawn outside the table
  // (@tanstack/react-table skills/table-state/SKILL.md, "Control a slice"). Nothing in the table
  // changes the filter, so there is no onColumnFiltersChange.
  const columnFilters = useMemo(
    () => (stagePosition === undefined ? [] : [{ id: 'stage', value: stagePosition }]),
    [stagePosition],
  );
  const table = useTable({
    features: candidatesTableFeatures,
    columns,
    data,
    meta,
    initialState: { sorting: DEFAULT_SORTING },
    state: { columnFilters },
  });

  return (
    <DataTable
      table={table}
      rowClassName={(row) => STATUS_ROW_TINTS[row.status]}
      emptyMessage={stagePosition === undefined ? 'No one has applied yet.' : 'No candidates in this stage.'}
    />
  );
}
