'use client';

import { type ReactNode, useMemo, useRef } from 'react';
import { candidateFilterChips, filterCandidates, hidesCandidates, NO_CANDIDATE_FILTERS } from '@repo/shared';
import { Fade } from '@animate-ui/react/primitives/effects/fade';
import { SearchIcon } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useSearchParams } from 'next/navigation';
import { RowHeight } from '@/components/row-height';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import type { BoardMatchRank, HighlightedQuestion, JobStage, PipelineColumn } from '@/lib/dal';
import { CandidateFilterChips } from './candidate-filter-chips';
import { CandidateFiltersPopover } from './candidate-filters-popover';
import { candidatesHref, candidatesPath } from './candidates-href';
import { CandidatesTable } from './candidates-table';
import type { CandidateRow } from './data-table-features';
import { PipelineBoard } from './pipeline-board';
import { useCandidateFilters } from './use-candidate-filters';
import { useCandidatesView } from './use-candidates-view';

/**
 * The table or the board, as ?view= says, both from the one board payload the layout read and both
 * narrowed by the same filters. Switching views and filtering render here, so they ask the server for no
 * data. The Candidates toolbar above them holds the `toolbar` slot, the search and the filters. It is
 * outside both views, so the view toggle stays mounted and its indicator can slide.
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
  /** The start of the Candidates toolbar: the view toggle and the Highlighted questions picker. */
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
  const params = useSearchParams();
  const hasRequirements = matchRank !== null;
  const job = useMemo(
    () => ({
      stages: stages.toSorted((a, b) => a.position - b.position),
      questions: highlightedQuestions,
      hasRequirements,
    }),
    [stages, highlightedQuestions, hasRequirements],
  );
  const { filters, update } = useCandidateFilters(job);
  const filtersButton = useRef<HTMLButtonElement>(null);

  const shownColumns = useMemo(() => filterCandidates(columns, filters, view), [columns, filters, view]);
  // One row per application. Memoized: the table expects the same `data` between renders.
  const rows: CandidateRow[] = useMemo(
    () => shownColumns.flatMap(({ applications, ...stage }) => applications.map((card) => ({ ...card, stage }))),
    [shownColumns],
  );
  const total = columns.reduce((sum, { applications }) => sum + applications.length, 0);
  const filtering = total > 0 && hidesCandidates(filters, view);

  const hrefFor = (application: string) =>
    candidatesHref(candidatesPath(companySlug, jobSlug), {
      view,
      application,
      params,
    });

  function clear() {
    update(() => NO_CANDIDATE_FILTERS);
    // The button that was pressed goes away with the filters.
    filtersButton.current?.focus();
  }

  const noMatch = (
    <div className="flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground">
      No candidates match these filters.
      <Button variant="outline" onClick={clear}>
        Clear filters
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {toolbar}
        <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
          <InputGroup className="sm:w-64">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search by name or email"
              placeholder="Search name or email"
              autoComplete="off"
              value={filters.search}
              onChange={(event) => {
                const search = event.target.value;
                update((current) => ({ ...current, search }));
              }}
            />
          </InputGroup>
          <CandidateFiltersPopover
            columns={columns}
            job={job}
            filters={filters}
            onChange={update}
            buttonRef={filtersButton}
          />
        </div>
        <CandidateFilterChips
          count={filtering ? `${rows.length} of ${total} candidates` : null}
          chips={candidateFilterChips(filters, job)}
          onRemove={(without) => {
            update(without);
            filtersButton.current?.focus();
          }}
          onClear={clear}
        />
      </div>
      {view === 'board' ? (
        <>
          <AnimatePresence initial={false}>
            {filtering && rows.length === 0 && (
              <Fade key="no-match">
                <RowHeight>{noMatch}</RowHeight>
              </Fade>
            )}
          </AnimatePresence>
          <PipelineBoard
            columns={shownColumns}
            chosenStageIds={filters.stageIds}
            noApplications={total === 0}
            emptyStageMessage={filtering ? 'No matches in this stage.' : 'No candidates in this stage.'}
            highlightedQuestions={highlightedQuestions}
            hrefFor={hrefFor}
            companySlug={companySlug}
            jobSlug={jobSlug}
            canMove={canMove}
          />
        </>
      ) : (
        <CandidatesTable
          data={rows}
          emptyMessage={filtering ? noMatch : 'No one has applied yet.'}
          highlightedQuestions={highlightedQuestions}
          matchRank={matchRank}
          canRecheck={canRecheck}
          meta={{ hrefFor }}
        />
      )}
    </div>
  );
}
