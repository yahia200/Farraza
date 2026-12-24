'use client';

import { useTable } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { newApplicationColumns } from './columns';
import { newApplicationsTableFeatures, type NewApplicationRow } from './data-table-features';

/** The table of New applications, on the overview and on its "Show all" page. */
export function NewApplicationsTable({
  companySlug,
  data,
  sortable = false,
  flush,
}: {
  companySlug: string;
  data: NewApplicationRow[];
  /** Offers sorting by Job and date: on for "Show all", off for the overview's few newest. */
  sortable?: boolean;
  /** Edge to edge in a card, as on the overview. */
  flush?: boolean;
}) {
  const table = useTable({
    features: newApplicationsTableFeatures,
    columns: newApplicationColumns,
    data,
    meta: { companySlug },
    enableSorting: sortable,
    // The order the API sends, so the Applied header shows it and can return to it.
    initialState: { sorting: [{ id: 'submittedAt', desc: true }] },
    // A row keeps its identity when others leave or are added, so the right one fades.
    getRowId: (row) => row.id,
  });

  return (
    // The columns follow the width of the table, not of the window.
    <div className="@container">
      <DataTable table={table} emptyMessage="No new applications." animateRows flush={flush} />
    </div>
  );
}
