'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { DataTableSortButton } from '@/components/data-table/data-table';
import { FlagMarker } from '@/components/dashboard/candidates/flag-marker';
import { ApplicationLink } from '@/components/dashboard/overview/application-link';
import { NARROW_ONLY, WIDE_ONLY } from '@/components/dashboard/overview/list-classes';
import { RejectedMarker } from '@/components/dashboard/overview/rejected-marker';
import { LocalDateTime } from '@/components/local-time';
import type { NewApplicationRow, NewApplicationsTableFeatures } from './data-table-features';

const columnHelper = createColumnHelper<NewApplicationsTableFeatures, NewApplicationRow>();

/** The shared <Table> doesn't wrap its cells; names and job titles can be long, so these do. */
const WRAP = 'whitespace-normal';

export const newApplicationColumns = columnHelper.columns([
  columnHelper.accessor((row) => row.candidate.name, {
    id: 'candidate',
    // A narrow table has no Job or Applied column, so their sort buttons sit here instead.
    header: ({ table }) => {
      const job = table.getColumn('job');
      const applied = table.getColumn('submittedAt');
      return (
        <div className="flex items-center justify-between gap-4">
          Candidate
          {job?.getCanSort() && applied?.getCanSort() && (
            <span className={`${NARROW_ONLY} flex gap-3`}>
              <DataTableSortButton column={job}>Job</DataTableSortButton>
              <DataTableSortButton column={applied}>Applied</DataTableSortButton>
            </span>
          )}
        </div>
      );
    },
    enableSorting: false,
    meta: { className: WRAP },
    // The marker is beside the name link, not inside it, because it is a button with a tooltip.
    cell: ({ row, table }) => {
      const { marker } = row.original;
      return (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {table.options.meta && (
              <span className="min-w-0 wrap-anywhere">
                <ApplicationLink companySlug={table.options.meta.companySlug} application={row.original} />
              </span>
            )}
            {marker?.type === 'flagged' && <FlagMarker flags={marker.flags} />}
            {marker?.type === 'rejected' && <RejectedMarker reasons={marker.reasons} />}
          </div>
          <div className={`${NARROW_ONLY} text-muted-foreground`}>
            <p className="wrap-anywhere">{row.original.job.title}</p>
            <p>
              <LocalDateTime iso={row.original.submittedAt} />
            </p>
          </div>
        </>
      );
    },
  }),
  columnHelper.accessor((row) => row.job.title, {
    id: 'job',
    header: ({ column }) =>
      column.getCanSort() ? <DataTableSortButton column={column}>Job</DataTableSortButton> : 'Job',
    sortFn: 'text',
    meta: { className: `${WRAP} ${WIDE_ONLY}` },
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.job.title}</span>,
  }),
  columnHelper.accessor('submittedAt', {
    header: ({ column }) =>
      column.getCanSort() ? <DataTableSortButton column={column}>Applied</DataTableSortButton> : 'Applied',
    // ISO dates sort correctly as text.
    sortFn: 'text',
    meta: { className: WIDE_ONLY },
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        <LocalDateTime iso={row.original.submittedAt} />
      </span>
    ),
  }),
]);
