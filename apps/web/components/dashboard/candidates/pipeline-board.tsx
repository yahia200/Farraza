'use client';

import {
  monitorForElements,
  type ElementEventPayloadMap,
} from '@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter';
import { applyMove } from '@repo/shared';
import { InboxIcon } from 'lucide-react';
import { startTransition, useEffect, useEffectEvent, useOptimistic, useState } from 'react';
import { moveApplication, type MoveApplicationResult } from '@/app/actions/applications';
import { Badge } from '@/components/ui/badge';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { useFinePointer } from '@/hooks/use-fine-pointer';
import { callFailedMessage } from '@/lib/action-failure';
import type { HighlightedQuestion, PipelineColumn } from '@/lib/dal';
import { CandidateCard } from './candidate-card';
import { readApplicationDrag, readStageDrop } from './pipeline-drag';
import { StageColumn } from './stage-column';

interface Move {
  applicationId: string;
  toStageId: string;
}

/**
 * A job's pipeline: one column per stage on desktop, one tab per stage on
 * phones.
 *
 * `columns` come from the server; `useOptimistic` shows a move at once (the
 * shared `applyMove` is the reducer) while the `moveApplication` action runs.
 * When the action's transition ends the board shows the server's columns
 * again: after a success they are the refreshed ones (the action revalidates
 * the page), after a failure they are unchanged, so the card snaps back and
 * a toast says why.
 *
 * Two ways to move a card, both only when `canMove` (interviewers get
 * neither): the "Move to stage" Select on each card (keyboard, touch, the
 * phone tabs), and dragging a card to another column, which is enabled only
 * on a desktop pointer (see hooks/use-fine-pointer.ts). Dropping a card on
 * its own column does nothing.
 *
 * Both layouts are in the HTML and CSS picks one at the `md` breakpoint
 * (768px, the same as hooks/use-mobile.ts). Switching in JS (useIsMobile)
 * would render desktop on the server and swap after hydration; see "Keep the
 * sidebar frame out of <Suspense>" in .claude/rules/web.md.
 */
export function PipelineBoard({
  columns,
  chosenStageIds,
  noApplications,
  emptyStageMessage,
  highlightedQuestions,
  hrefFor,
  companySlug,
  jobSlug,
  canMove,
}: {
  /** Every Stage, with the cards the filters leave. */
  columns: PipelineColumn[];
  /** The Stages chosen in the filters: highlighted, and the others stay, as a card may go there. */
  chosenStageIds: string[];
  /** Nobody applied to the Job at all, which is not the same as no card left by the filters. */
  noApplications: boolean;
  emptyStageMessage: string;
  /** Shown on every card, under the name; empty leaves the cards as they were. */
  highlightedQuestions: HighlightedQuestion[];
  hrefFor: (applicationId: string) => string;
  companySlug: string;
  jobSlug: string;
  canMove: boolean;
}) {
  const [optimisticColumns, addMove] = useOptimistic(columns, (current, { applicationId, toStageId }: Move) =>
    applyMove(current, applicationId, toStageId),
  );
  const [announcement, setAnnouncement] = useState('');
  const finePointer = useFinePointer();
  const canDrag = canMove && finePointer;
  const stages = columns.map(({ id, name }) => ({ id, name }));

  function move(applicationId: string, toStageId: string) {
    const from = optimisticColumns.find((column) => column.applications.some((card) => card.id === applicationId));
    const card = from?.applications.find((candidate) => candidate.id === applicationId);
    const to = optimisticColumns.find((column) => column.id === toStageId);
    // Same stage (or something that isn't on the board): no API call, no optimistic update.
    if (!from || !card || !to || from.id === toStageId) return;

    startTransition(async () => {
      addMove({ applicationId, toStageId });
      let result: MoveApplicationResult;
      try {
        // The column the card is shown in, our own move in progress included: Server Actions run one at
        // a time, so that move has landed by then. The server's column would refuse a quick second move.
        result = await moveApplication(companySlug, jobSlug, applicationId, {
          stageId: toStageId,
          fromStageId: from.id,
        });
      } catch (error) {
        // The request itself failed (offline, server down). The card snaps back when the transition ends; no error boundary.
        // A redirect to sign-in is thrown on from here, which ends the transition too, so the card snaps back as well.
        result = { formError: callFailedMessage(error) };
      }
      // Announced only once the server has answered, so a screen reader never hears "Moved" for a card that snaps back.
      if (result.ok) {
        setAnnouncement(`Moved ${card.candidate.name} to ${to.name}.`);
      } else {
        setAnnouncement(`Couldn't move ${card.candidate.name} to ${to.name}.`);
        toast.add({ type: 'error', title: "Couldn't move the candidate", description: result.formError });
      }
    });
  }

  // A drop anywhere is handled here, in one place. An Effect Event, so the
  // monitor below is registered once and still calls the latest `move`
  // (re-registering a monitor in the middle of a drag would be risky).
  const onDrop = useEffectEvent(({ source, location }: ElementEventPayloadMap['onDrop']) => {
    const drag = readApplicationDrag(source.data);
    // The innermost drop target that is a stage column; none = dropped outside the columns.
    const toStageId = location.current.dropTargets.map((target) => readStageDrop(target.data)).find(Boolean);
    if (drag && toStageId) {
      move(drag.applicationId, toStageId);
    }
  });
  useEffect(() => {
    if (!canDrag) return;
    return monitorForElements({
      canMonitor: ({ source }) => readApplicationDrag(source.data) !== null,
      onDrop,
    });
  }, [canDrag]);

  if (noApplications) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <InboxIcon />
          </EmptyMedia>
          <EmptyTitle>No one has applied yet</EmptyTitle>
          <EmptyDescription>Candidates will appear here, in their stage, as they apply.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <>
      {/* Announces a move to screen readers: the card leaves the control that was used. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {/* `w-0 min-w-full`: the row scrolls inside the page instead of its width (5+ columns) widening the whole layout. */}
      <div className="hidden p-4 w-0 min-w-full gap-3 overflow-x-auto md:flex flex-wrap justify-around">
        {optimisticColumns.map((column) => (
          <StageColumn
            key={column.id}
            column={column}
            chosen={chosenStageIds.includes(column.id)}
            acceptsDrops={canDrag}
          >
            <StageCards
              column={column}
              highlightedQuestions={highlightedQuestions}
              stages={stages}
              hrefFor={hrefFor}
              emptyMessage={emptyStageMessage}
              canMove={canMove}
              canDrag={canDrag}
              onMove={move}
            />
          </StageColumn>
        ))}
      </div>

      <Tabs defaultValue={optimisticColumns[0]?.id} className="md:hidden">
        {/* Six stages don't fit a phone: the list scrolls sideways (the cards below never do). */}
        <TabsList className="w-full justify-around overflow-x-auto">
          {optimisticColumns.map((column) => (
            <TabsTrigger key={column.id} value={column.id} className="flex-none">
              {/* Always there, so that it can grow in; the negative margin is the tab's gap. */}
              <span
                aria-hidden="true"
                data-chosen={chosenStageIds.includes(column.id) || undefined}
                className="-mr-2 h-1.5 w-0 rounded-full bg-primary opacity-0 transition-[width,margin,opacity] duration-300 data-chosen:mr-0 data-chosen:w-1.5 data-chosen:opacity-100 motion-reduce:transition-none"
              />
              {chosenStageIds.includes(column.id) && <span className="sr-only">Chosen in the filters:</span>}
              {column.name}
              <Badge variant="secondary">{column.applications.length}</Badge>
            </TabsTrigger>
          ))}
        </TabsList>
        {optimisticColumns.map((column) => (
          <TabsContent key={column.id} value={column.id}>
            {/* One column at a time, so there is nothing to drop on: no drag here. */}
            <StageCards
              column={column}
              highlightedQuestions={highlightedQuestions}
              stages={stages}
              hrefFor={hrefFor}
              emptyMessage={emptyStageMessage}
              canMove={canMove}
              canDrag={false}
              onMove={move}
            />
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}

function StageCards({
  column,
  highlightedQuestions,
  stages,
  hrefFor,
  emptyMessage,
  canMove,
  canDrag,
  onMove,
}: {
  column: PipelineColumn;
  highlightedQuestions: HighlightedQuestion[];
  stages: { id: string; name: string }[];
  hrefFor: (applicationId: string) => string;
  emptyMessage: string;
  canMove: boolean;
  canDrag: boolean;
  onMove: (applicationId: string, toStageId: string) => void;
}) {
  if (column.applications.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-4 py-8 text-center text-xs text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {column.applications.map((card) => (
        <li key={card.id}>
          <CandidateCard
            card={card}
            highlightedQuestions={highlightedQuestions}
            stageId={column.id}
            stages={stages}
            hrefFor={hrefFor}
            canMove={canMove}
            canDrag={canDrag}
            onMove={onMove}
          />
        </li>
      ))}
    </ul>
  );
}
