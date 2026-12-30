import type { ReactNode } from 'react';

/**
 * The overview's sections: applications at full width, then the job cards under them, two side by
 * side once the content area is at least 48rem wide (a container query, so an open sidebar counts)
 * and stacked below that. A card alone takes the full width, and an empty row takes no room.
 */
export function OverviewColumns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="@container">
      <div className="flex flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-4">{main}</div>
        <div className="grid grid-cols-1 items-start gap-4 *:min-w-0 empty:hidden @3xl:grid-cols-2 @3xl:*:only:col-span-2">
          {side}
        </div>
      </div>
    </div>
  );
}
