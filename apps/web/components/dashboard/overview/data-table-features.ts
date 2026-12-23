import { createSortedRowModel, rowSortingFeature, sortFn_text, tableFeatures } from '@tanstack/react-table';
import type { DataTableColumnMeta } from '@/components/data-table/data-table';
import type { NewApplication } from '@/lib/dal';

/** One table row: an Unseen Application. */
export type NewApplicationRow = NewApplication;

export interface NewApplicationsTableMeta {
  /** For the name link to the candidate's sheet, under the row's own Job. */
  companySlug: string;
}

/**
 * TanStack Table v9 setup for New applications, as for the members table. The API sends the rows
 * newest first. Sorting by Job or date happens in the browser (the owner's call), so it orders the
 * loaded rows only; "Load more" sorts its rows in with them.
 */
export const newApplicationsTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
  tableMeta: {} as NewApplicationsTableMeta,
  columnMeta: {} as DataTableColumnMeta,
});

export type NewApplicationsTableFeatures = typeof newApplicationsTableFeatures;
