'use client';

import Link from 'next/link';
import { KanbanIcon, TableIcon } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { candidatesHref, type CandidatesView } from './candidates-href';

const VIEWS = [
  { view: 'table', label: 'Table', Icon: TableIcon },
  { view: 'board', label: 'Board', Icon: KanbanIcon },
] as const satisfies readonly { view: CandidatesView; label: string; Icon: unknown }[];

/**
 * Switches the Candidates page between its table and board views. Shadcn Tabs
 * (so it gets the same sliding indicator), but each tab is a Link rendered
 * through Base UI's `render` + `nativeButton={false}`
 * (docs/react/components/tabs.md, "Rendering as links"): the view lives in the
 * URL (?view=) and is rendered by the server, so `value` is controlled by the
 * page's `view` and there are no panels. The indicator moves once the new
 * page arrives. The open candidate (?application=) is kept when switching.
 *
 * The links have no `prefetch` prop on purpose: `prefetch` (= true) resolves
 * ?view= ahead of the click, which is another server render, and another read of
 * the board, for a view nobody may open
 * (node_modules/next/dist/docs/app/api-reference/components/link.md,
 * "prefetch"). The price is that switching views waits for that render.
 */
export function CandidatesViewToggle({
  basePath,
  view,
  application,
}: {
  basePath: string;
  view: CandidatesView;
  application?: string;
}) {
  return (
    <Tabs value={view} aria-label="Candidates view">
      <TabsList>
        {VIEWS.map(({ view: target, label, Icon }) => (
          <TabsTrigger
            key={target}
            value={target}
            nativeButton={false}
            render={<Link href={candidatesHref(basePath, { view: target, application })} scroll={false} />}
          >
            <Icon />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
