import {
  createSortedRowModel,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
} from '@tanstack/react-table';
import type { DataTableColumnMeta } from '@/components/data-table/data-table';
import type { ApplicationSummary } from '@/lib/dal';

/** One table row: an application. */
export type CandidateRow = ApplicationSummary;

export interface CandidatesTableMeta {
  /** The link of a row: the candidate's own route, which opens the sheet over this table. */
  hrefFor: (applicationId: string) => string;
}

/**
 * TanStack Table v9 setup for a job's candidates: sorting. The filters are not the table's: the board
 * has them too, so `CandidatesViews` narrows the list before either view gets it.
 */
export const candidatesTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  // `basic` compares numbers: stages sort by their pipeline position.
  sortFns: { text: sortFn_text, basic: sortFn_basic },
  tableMeta: {} as CandidatesTableMeta,
  columnMeta: {} as DataTableColumnMeta,
});

export type CandidatesTableFeatures = typeof candidatesTableFeatures;
