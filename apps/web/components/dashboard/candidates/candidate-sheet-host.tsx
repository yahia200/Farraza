'use client';

import { createContext, useContext, useEffect } from 'react';

/** What a candidate's sheet can hold that is not saved yet. */
export type UnsavedWork = 'note' | 'rating';

/**
 * What the sheet over the company overview does for the candidate inside it. On a Job's Candidates
 * there is none: a save there renders the page again by itself.
 */
export interface CandidateSheetHost {
  /** The Application is on screen. */
  onSeen: (applicationId: string, jobSlug: string) => void;
  /**
   * A quiet save (`refreshAfterSave` in app/actions/applications.ts) was answered: reads the candidate
   * again. Call it inside the save's transition, or `useOptimistic` drops the new value before the
   * fresh one is there (https://react.dev/reference/react/useOptimistic).
   */
  onSaveAnswered: (applicationId: string, saved?: { rating: boolean }) => void;
  /** Whether there is unsaved work, so that the sheet asks before leaving it behind. */
  reportUnsaved: (work: UnsavedWork, unsaved: boolean) => void;
  /** A link in the sheet leaves the overview. */
  onLeave: () => void;
}

const CandidateSheetHostContext = createContext<CandidateSheetHost | null>(null);

export const CandidateSheetHostProvider = CandidateSheetHostContext.Provider;

export function useCandidateSheetHost(): CandidateSheetHost | null {
  return useContext(CandidateSheetHostContext);
}

/**
 * Tells the sheet, if it asks, whether a control holds unsaved work. A save on its way is not: it goes
 * through whoever is shown by then, and its toast says so if it fails.
 */
export function useReportUnsaved(work: UnsavedWork, unsaved: boolean) {
  const host = useCandidateSheetHost();
  useEffect(() => {
    if (!host) return;
    host.reportUnsaved(work, unsaved);
    return () => host.reportUnsaved(work, false);
  }, [host, work, unsaved]);
}
