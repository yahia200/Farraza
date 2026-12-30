'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { FlagMarker } from '@/components/dashboard/candidates/flag-marker';
import { ApplicationLink } from '@/components/dashboard/overview/application-link';
import { CANDIDATE_WIDTH, JOB_WIDTH, NARROW_ONLY, WIDE_ONLY } from '@/components/dashboard/overview/list-classes';
import { RejectedMarker } from '@/components/dashboard/overview/rejected-marker';
import { LocalDateTime } from '@/components/local-time';
import type { NewApplicationRow, NewApplicationsTableFeatures } from './data-table-features';

const columnHelper = createColumnHelper<NewApplicationsTableFeatures, NewApplicationRow>();

/** The shared <Table> doesn't wrap its cells; names and job titles can be long, so these do. */
const WRAP = 'whitespace-normal';

export const newApplicationColumns = columnHelper.columns([
  columnHelper.accessor((row) => row.candidate.name, {
    id: 'candidate',
    header: 'Candidate',
    meta: { className: `${WRAP} ${CANDIDATE_WIDTH}` },
    // The marker is beside the name link, not inside it, because it is a button with a tooltip.
    cell: ({ row, table }) => {
      const { marker } = row.original;
      return (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {table.options.meta && (
              <span className="min-w-0 wrap-anywhere">
                <ApplicationLink companySlug={table.options.meta.companySlug} application={row.original} list="new" />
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
    header: 'Job',
    meta: { className: `${WRAP} ${WIDE_ONLY} ${JOB_WIDTH}` },
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.job.title}</span>,
  }),
  columnHelper.accessor('submittedAt', {
    header: 'Applied',
    meta: { className: WIDE_ONLY },
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        <LocalDateTime iso={row.original.submittedAt} />
      </span>
    ),
  }),
]);
