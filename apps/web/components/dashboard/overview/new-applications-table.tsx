'use client';

import { useTable } from '@tanstack/react-table';
import { DataTable } from '@/components/data-table/data-table';
import { newApplicationColumns } from './columns';
import { newApplicationsTableFeatures, type NewApplicationRow } from './data-table-features';

/** The table of New applications in its card on the overview, edge to edge. */
export function NewApplicationsTable({
  companySlug,
  data,
}: {
  companySlug: string;
  /** In the order the API sends them, newest first. */
  data: NewApplicationRow[];
}) {
  const table = useTable({
    features: newApplicationsTableFeatures,
    columns: newApplicationColumns,
    data,
    meta: { companySlug },
    // A row keeps its identity when others leave or are added, so the right one fades.
    getRowId: (row) => row.id,
  });

  return (
    // The columns follow the width of the table, not of the window.
    <div className="@container">
      <DataTable table={table} emptyMessage="No new applications." animateRows flush />
    </div>
  );
}
