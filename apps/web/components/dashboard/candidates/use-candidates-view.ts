'use client';

import { useSearchParams } from 'next/navigation';
import type { CandidatesView } from '@repo/shared';
import { parseView } from './candidates-href';

/**
 * The view in the URL (?view=board). Read in the browser because the list and the sheet live in the
 * Candidates layout, and layouts get no searchParams
 * (node_modules/next/dist/docs/app/api-reference/file-conventions/layout.md, "Query params").
 * useSearchParams needs a <Suspense> above it (api-reference/functions/use-search-params.md).
 */
export function useCandidatesView(): CandidatesView {
  return parseView(useSearchParams().get('view'));
}
