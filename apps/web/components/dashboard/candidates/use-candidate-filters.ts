'use client';

import { useLayoutEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  candidateFilterParams,
  readCandidateFilters,
  type CandidateFilterJob,
  type CandidateFilters,
} from '@repo/shared';
import { candidatesHref, parseView } from './candidates-href';

/**
 * The filters of the candidate list and how to change them. They live in the URL, except the search:
 * that is state, so it lasts while the Candidates tab is open (a candidate's sheet or the other view
 * keeps it, a refresh or another tab doesn't). `job` must keep its identity between renders.
 */
export function useCandidateFilters(job: CandidateFilterJob) {
  const params = useSearchParams();
  const [search, setSearch] = useState('');
  // Next.js keeps a page that was left, with its state, so the search would outlive the other filters
  // (node_modules/next/dist/docs/app/guides/preserving-ui-state.md, "Expandable UI").
  useLayoutEffect(() => () => setSearch(''), []);
  const filters = useMemo(() => ({ ...readCandidateFilters(params, job), search }), [params, job, search]);

  /**
   * Starts from the URL as it is now, not from `filters`: Next.js updates `useSearchParams` in a
   * transition, so a second quick click would otherwise undo the first. `replaceState` asks the server
   * for nothing (node_modules/next/dist/docs/app/getting-started/linking-and-navigating.md, "Native
   * History API").
   */
  function update(change: (current: CandidateFilters) => CandidateFilters) {
    const { pathname, search: query } = window.location;
    const current = new URLSearchParams(query);
    const next = change({ ...readCandidateFilters(current, job), search });
    setSearch(next.search);
    const href = candidatesHref(pathname, {
      view: parseView(current.get('view')),
      params: candidateFilterParams(next),
    });
    if (href !== `${pathname}${query}`) window.history.replaceState(null, '', href);
  }

  return { filters, update };
}
