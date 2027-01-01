'use client';

import { dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import type { PipelineColumn } from '@/lib/dal';
import { readApplicationDrag, stageDropData } from './pipeline-drag';

/**
 * One stage column of the desktop board: its heading, count, and cards (the
 * children). When `acceptsDrops`, a dragged candidate can be dropped on it;
 * the column the card came from is not a target, so dropping a card back
 * where it started is a no-op by construction. The board's monitor reacts to
 * the drop; the column only highlights itself while a card is over it.
 */
export function StageColumn({
  column,
  chosen,
  acceptsDrops,
  children,
}: {
  column: PipelineColumn;
  /** Chosen in the Stage filter, which highlights a column here and hides none. */
  chosen: boolean;
  acceptsDrops: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [isOver, setIsOver] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!acceptsDrops || !element) return;
    return dropTargetForElements({
      element,
      getData: () => stageDropData(column.id),
      canDrop: ({ source }) => {
        const drag = readApplicationDrag(source.data);
        return drag !== null && drag.fromStageId !== column.id;
      },
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: () => setIsOver(false),
    });
  }, [acceptsDrops, column.id]);

  return (
    <section
      ref={ref}
      aria-labelledby={`stage-${column.id}`}
      data-over={isOver || undefined}
      data-chosen={chosen || undefined}
      className="flex w-full min-w-[20ch] max-w-[49%] lg:max-w-[32%] xl:max-w-[24%] 2xl:max-w-[15.75%] flex-col gap-3 rounded-2xl border border-transparent bg-muted/50 p-3 ring-2 ring-transparent transition-[color,background-color,border-color,box-shadow] data-chosen:border-primary/50 data-chosen:bg-primary/5 data-over:bg-muted data-over:ring-ring"
    >
      <header className="flex items-center justify-between gap-2">
        <h2 id={`stage-${column.id}`} className="truncate text-sm font-medium">
          {column.name}
        </h2>
        {chosen && <span className="sr-only">Chosen in the filters</span>}
        <Badge variant="secondary">{column.applications.length}</Badge>
      </header>
      {children}
    </section>
  );
}
