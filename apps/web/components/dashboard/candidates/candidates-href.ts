import { keptFilterParams, type CandidatesView } from '@repo/shared';

/** `table` is the default and has no ?view. */
export function parseView(value: string | string[] | null | undefined): CandidatesView {
  return value === 'board' ? 'board' : 'table';
}

/** The path of a job's Candidates, without a query: what `candidatesHref` starts from. */
export function candidatesPath(companySlug: string, jobSlug: string) {
  return `/dashboard/${companySlug}/jobs/${jobSlug}/candidates`;
}

/**
 * A link into a job's Candidates: the list, or with `application` that candidate's sheet, which is a
 * route of its own below the list (candidates/[applicationId]). ?view=board (omitted for the default
 * table) says which view is behind it. Of `params`, the current URL's, the link keeps the filters.
 */
export function candidatesHref(
  basePath: string,
  {
    view,
    application,
    params,
  }: {
    view: CandidatesView;
    application?: string;
    params?: Iterable<[string, string]>;
  },
) {
  const path = application ? `${basePath}/${encodeURIComponent(application)}` : basePath;
  const query = keptFilterParams(params ?? []);
  if (view === 'board') query.set('view', 'board');
  return query.size > 0 ? `${path}?${query}` : path;
}

/**
 * The route of the Candidates layout, which holds the board and table; the candidate sheet is below
 * it. Actions that change what they show call `revalidatePath(CANDIDATES_ROUTE, 'layout')`: a path
 * without the type would cover only the list page, not this layout. A route file path keeps its route
 * group (node_modules/next/dist/docs/app/api-reference/functions/revalidatePath.md).
 */
export const CANDIDATES_ROUTE = '/(dashboard)/dashboard/[companySlug]/jobs/[jobSlug]/candidates';
