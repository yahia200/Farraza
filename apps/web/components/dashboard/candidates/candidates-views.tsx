'use client';

import { type ReactNode, useMemo, useState } from 'react';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { AnimatePresence } from 'motion/react';
import type { BoardMatchRank, HighlightedQuestion, JobStage, PipelineColumn } from '@/lib/dal';
import { candidatesPath } from './candidates-href';
import { CandidatesTable } from './candidates-table';
import type { CandidateRow } from './data-table-features';
import { PipelineBoard } from './pipeline-board';
import { StageFilter } from './stage-filter';
import { useCandidatesView } from './use-candidates-view';

/**
 * The table or the board, as ?view= says, both from the one board payload the layout read. Switching
 * views renders here, so it asks the server for no data. The row above them holds the `toolbar` and, at
 * the other end, the table's stage filter. The row is outside both views, so the view toggle stays
 * mounted and its indicator can slide.
 */
export function CandidatesViews({
  toolbar,
  columns,
  highlightedQuestions,
  stages,
  matchRank,
  companySlug,
  jobSlug,
  canMove,
  canRecheck,
}: {
  /** The start of the row: the view toggle and the Highlighted questions picker. */
  toolbar: ReactNode;
  columns: PipelineColumn[];
  highlightedQuestions: HighlightedQuestion[];
  stages: JobStage[];
  matchRank: BoardMatchRank | null;
  companySlug: string;
  jobSlug: string;
  canMove: boolean;
  canRecheck: boolean;
}) {
  const view = useCandidatesView();
  // Kept here, so a look at the board and back doesn't lose the chosen stage.
  const [stagePosition, setStagePosition] = useState<number>();
  const basePath = candidatesPath(companySlug, jobSlug);
  // One row per application. Memoized: the table expects the same `data` between renders.
  const rows: CandidateRow[] = useMemo(
    () => columns.flatMap(({ applications, ...stage }) => applications.map((card) => ({ ...card, stage }))),
    [columns],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {toolbar}
        <AnimatePresence initial={false}>
          {view === 'table' && (
            <Fade key="stage-filter" className="ml-auto">
              <StageFilter rows={rows} stages={stages} value={stagePosition} onChange={setStagePosition} />
            </Fade>
          )}
        </AnimatePresence>
      </div>
      {view === 'board' ? (
        <PipelineBoard
          columns={columns}
          highlightedQuestions={highlightedQuestions}
          basePath={basePath}
          companySlug={companySlug}
          jobSlug={jobSlug}
          canMove={canMove}
        />
      ) : (
        <CandidatesTable
          data={rows}
          stagePosition={stagePosition}
          highlightedQuestions={highlightedQuestions}
          matchRank={matchRank}
          canRecheck={canRecheck}
          meta={{ basePath }}
        />
      )}
    </div>
  );
}
