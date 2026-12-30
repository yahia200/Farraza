'use client';

import { useEffect } from 'react';
import { refreshCandidates } from '@/app/actions/jobs';

/** Whether the sheet over the overview saved something the browser's copies of the Candidates pages lack. */
let outdated = false;

export function markBoardOutdated() {
  outdated = true;
}

/**
 * In the Candidates layout: after such a save, drops those copies once the board or table is next on
 * screen. An Effect runs then even when browser Back brings the page back from its hidden `<Activity>`
 * (`node_modules/next/dist/docs/app/guides/preserving-ui-state.md`). `router.refresh()` is not
 * enough: on Back the board still showed the old Stage.
 */
export function RefreshOutdatedBoard() {
  useEffect(() => {
    if (!outdated) return;
    outdated = false;
    refreshCandidates().catch(() => {
      // Tried again when the board is next shown.
      outdated = true;
    });
  }, []);

  return null;
}
