import type { ReactNode } from 'react';

/**
 * The overview's sections: applications on the left, job lists on the right, once the content area is
 * at least 48rem wide (a container query, so an open sidebar counts). Below that they stack in the
 * same order. A side column with nothing to show takes no room.
 */
export function OverviewColumns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="@container">
      <div className="flex flex-col gap-4 @3xl:flex-row @3xl:items-start">
        <div className="flex min-w-0 flex-col gap-4 @3xl:flex-3">{main}</div>
        <div className="flex min-w-0 flex-col gap-4 empty:hidden @3xl:flex-2">{side}</div>
      </div>
    </div>
  );
}
