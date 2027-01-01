'use client';

import type { CandidatesView } from '@repo/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { KanbanIcon, TableIcon } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { candidatesHref } from './candidates-href';
import { useCandidatesView } from './use-candidates-view';

const VIEWS = [
  { view: 'table', label: 'Table', Icon: TableIcon },
  { view: 'board', label: 'Board', Icon: KanbanIcon },
] as const satisfies readonly { view: CandidatesView; label: string; Icon: unknown }[];

/**
 * Switches the Candidates page between its table and board views. Shadcn Tabs
 * (so it gets the same sliding indicator), but each tab is a Link rendered
 * through Base UI's `render` + `nativeButton={false}`
 * (docs/react/components/tabs.md, "Rendering as links"): the view lives in the
 * URL (?view=), so `value` is controlled by it and there are no panels
 * (CandidatesViews draws the chosen view).
 *
 * The links have no `prefetch` prop on purpose: with it, each link would be
 * another server render ahead of a click that may never come
 * (node_modules/next/dist/docs/app/api-reference/components/link.md,
 * "prefetch").
 */
export function CandidatesViewToggle({ basePath }: { basePath: string }) {
  const view = useCandidatesView();
  // The other view keeps the filters.
  const params = useSearchParams();
  return (
    <Tabs value={view} aria-label="Candidates view">
      <TabsList>
        {VIEWS.map(({ view: target, label, Icon }) => (
          <TabsTrigger
            key={target}
            value={target}
            nativeButton={false}
            render={<Link href={candidatesHref(basePath, { view: target, params })} scroll={false} />}
          >
            <Icon />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
