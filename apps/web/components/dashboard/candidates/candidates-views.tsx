'use client';

import { useMemo } from 'react';
import type { HighlightedQuestion, JobStage, PipelineColumn } from '@/lib/dal';
import { candidatesPath } from './candidates-href';
import { CandidatesTable } from './candidates-table';
import type { CandidateRow } from './data-table-features';
import { PipelineBoard } from './pipeline-board';
import { useCandidatesView } from './use-candidates-view';

/**
 * The table or the board, as ?view= says, both from the one board payload the layout read. Switching
 * views renders here, so it asks the server for no data.
 */
export function CandidatesViews({
  columns,
  highlightedQuestions,
  stages,
  requirementCount,
  companySlug,
  jobSlug,
  canMove,
}: {
  columns: PipelineColumn[];
  highlightedQuestions: HighlightedQuestion[];
  stages: JobStage[];
  requirementCount: number;
  companySlug: string;
  jobSlug: string;
  canMove: boolean;
}) {
  const view = useCandidatesView();
  const basePath = candidatesPath(companySlug, jobSlug);
  // One row per application. Memoized: the table expects the same `data` between renders.
  const rows: CandidateRow[] = useMemo(
    () => columns.flatMap(({ applications, ...stage }) => applications.map((card) => ({ ...card, stage }))),
    [columns],
  );

  return view === 'board' ? (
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
      stages={stages}
      highlightedQuestions={highlightedQuestions}
      requirementCount={requirementCount}
      meta={{ basePath }}
    />
  );
}
