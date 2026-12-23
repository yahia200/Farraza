'use client';

import { unstable_rethrow } from 'next/navigation';
import { useMemo, useState, useTransition, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { Button as AnimateButton } from '@animate-ui/react/primitives/buttons/button';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { loadNewApplications, type LoadNewApplicationsResult } from '@/app/actions/overview';
import { MarkAllSeenButton } from '@/components/dashboard/overview/mark-all-seen-button';
import { NewApplicationsTable } from '@/components/dashboard/overview/new-applications-table';
import { NewApplicationsTableSkeleton, SkeletonGroup } from '@/components/dashboard/skeletons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import type { NewApplicationsPage } from '@/lib/dal';

const HEADER = 'flex flex-wrap items-end justify-between gap-4';

/** The rows "Load more" added to one first page. */
function nothingMore(firstPage: NewApplicationsPage) {
  return { firstPage, items: [] as NewApplicationsPage['items'], nextCursor: firstPage.nextCursor };
}

/**
 * All of the Member's New applications: the first page from the server, and the pages "Load more"
 * adds below it. When the server sends a new first page (coming back to the page, "mark all as
 * seen"), the added rows are dropped, so nothing opened since stays listed.
 */
export function AllNewApplications({
  title,
  companySlug,
  firstPage,
}: {
  /** The page's heading, rendered by the server: `PageTitle`'s module reads server-only data. */
  title: ReactNode;
  companySlug: string;
  firstPage: NewApplicationsPage;
}) {
  const [more, setMore] = useState(() => nothingMore(firstPage));
  const [pending, startTransition] = useTransition();
  // Adjusted while rendering: https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  if (more.firstPage !== firstPage) setMore(nothingMore(firstPage));
  // The same array between renders, as TanStack Table expects.
  const items = useMemo(() => [...firstPage.items, ...more.items], [firstPage, more]);
  const { nextCursor } = more;

  function loadMore(after: string) {
    startTransition(async () => {
      let result: LoadNewApplicationsResult;
      try {
        result = await loadNewApplications(companySlug, after);
      } catch (error) {
        unstable_rethrow(error); // a redirect to sign-in must not be swallowed
        // The action returns API failures, but a dropped connection or a server error still throws.
        result = { formError: 'Check your connection and try again.' };
      }
      const { page, formError } = result;
      if (!page) {
        toast.add({ type: 'error', title: "Couldn't load more applications", description: formError });
        return;
      }
      setMore((current) =>
        // A first page that arrived meanwhile starts the list over.
        current.firstPage === firstPage
          ? { firstPage, items: [...current.items, ...page.items], nextCursor: page.nextCursor }
          : current,
      );
    });
  }

  return (
    <>
      <div className={HEADER}>
        {title}
        <AnimatePresence initial={false}>
          {items.length > 0 && (
            <Fade key="mark-all-seen">
              <MarkAllSeenButton companySlug={companySlug} />
            </Fade>
          )}
        </AnimatePresence>
      </div>
      <NewApplicationsTable companySlug={companySlug} data={items} sortable />
      <AnimatePresence>
        {nextCursor && (
          <Fade key="load-more" className="flex justify-center">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => loadMore(nextCursor)}
              // As in MarkAllSeenButton: Animate UI's press scale, without `transition-all`.
              render={<AnimateButton />}
              className="transition-colors"
            >
              {pending && <Spinner data-icon="inline-start" />}
              Load more
            </Button>
          </Fade>
        )}
      </AnimatePresence>
    </>
  );
}

/** The page while it loads: the heading and its button, then the table. */
export function AllNewApplicationsSkeleton() {
  return (
    <SkeletonGroup label="Loading new applications" className="flex flex-col gap-4">
      <div className={HEADER} aria-hidden="true">
        <div className="space-y-1">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-7 w-44" />
        </div>
        <Skeleton className="h-7 w-36 rounded-4xl" />
      </div>
      <NewApplicationsTableSkeleton rows={8} />
    </SkeletonGroup>
  );
}
