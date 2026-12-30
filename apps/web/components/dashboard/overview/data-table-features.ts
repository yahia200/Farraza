import { tableFeatures } from '@tanstack/react-table';
import type { DataTableColumnMeta } from '@/components/data-table/data-table';
import type { NewApplication } from '@/lib/dal';

/** One table row: an Unseen Application. */
export type NewApplicationRow = NewApplication;

export interface NewApplicationsTableMeta {
  /** For the name link to the candidate's sheet, under the row's own Job. */
  companySlug: string;
}

/** TanStack Table v9 setup for New applications, as for the members table but with no sorting. */
export const newApplicationsTableFeatures = tableFeatures({
  tableMeta: {} as NewApplicationsTableMeta,
  columnMeta: {} as DataTableColumnMeta,
});

export type NewApplicationsTableFeatures = typeof newApplicationsTableFeatures;
