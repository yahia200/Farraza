'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TABS = [
  { title: 'Overview', path: '' },
  { title: 'Application form', path: '/form' },
  { title: 'Candidates', path: '/candidates' },
  { title: 'Settings', path: '/settings' },
] as const;

/**
 * The job's sections as shadcn Tabs whose triggers are links (Base UI
 * docs/react/components/tabs.md, "Rendering as links"): each section is its own
 * page with its own URL, so `value` follows the pathname and there are no panels.
 * useParams() suspends for dynamic segments under Cache Components, hence the
 * <Suspense> (03-api-reference/04-functions/use-params.md).
 *
 * The links have no `prefetch` prop on purpose. With partialPrefetching on, the
 * default loads only each route's App Shell, while `prefetch` (= true) also
 * resolves what depends on the params: one server render per tab, each reading
 * the API, for tabs nobody may open, the board among them ('use cache: private'
 * keeps nothing on the server to share between those renders). The price is that
 * a tab click may show its skeleton briefly
 * (node_modules/next/dist/docs/app/guides/optimizing-prefetching.md;
 * app/api-reference/components/link.md, "prefetch").
 */
export function JobTabs() {
  return (
    <Suspense fallback={<TabList />}>
      <JobTabLinks />
    </Suspense>
  );
}

function JobTabLinks() {
  const { companySlug, jobSlug } = useParams<{ companySlug: string; jobSlug: string }>();
  const pathname = usePathname();
  const base = `/dashboard/${companySlug}/jobs/${jobSlug}`;
  return <TabList base={base} pathname={pathname} />;
}

/** Without `base` (the static shell), the tabs show but aren't links yet. */
function TabList({ base, pathname }: { base?: string; pathname?: string }) {
  // A section stays selected on the routes below it (a candidate is /candidates/<id>). Overview has
  // no path of its own, so it matches only itself.
  const current =
    base === undefined
      ? null
      : (TABS.find((tab) => pathname === base + tab.path || (tab.path && pathname?.startsWith(`${base}${tab.path}/`)))
          ?.title ?? null);
  return (
    <Tabs value={current} aria-label="Job sections" className="w-full">
      <TabsList variant="line" className="w-full border-b px-0 *:-mb-1">
        {TABS.map((tab) => (
          <TabsTrigger
            key={tab.title}
            value={tab.title}
            {...(base !== undefined && {
              nativeButton: false,
              render: <Link href={base + tab.path} />,
            })}
          >
            {tab.title}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
