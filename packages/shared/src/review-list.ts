import { NEW_APPLICATIONS_COUNT_LIMIT } from './applications.js';

/**
 * The list behind Previous and Next in the sheet over the overview: a copy of a table's rows, kept
 * while the sheet is open. "Done" means opened for New applications, and rated for Waiting for
 * your rating.
 */

/** The table's rows in their order. Someone who is no longer in it (a reload, a link) comes first. */
export function startReview<Person extends { id: string }>(rows: Person[], open: Person): Person[] {
  return rows.some(({ id }) => id === open.id) ? rows : [open, ...rows];
}

/** Adds the people who are not listed yet at the end. The same list when there are none. */
export function joinReview<Person extends { id: string }>(list: Person[], arrivals: Person[]): Person[] {
  const listed = new Set(list.map(({ id }) => id));
  const joining = arrivals.filter(({ id }) => {
    if (listed.has(id)) return false;
    listed.add(id);
    return true;
  });
  return joining.length === 0 ? list : [...list, ...joining];
}

/** `blocked`: the last in the list, while someone before them is not done. */
export type ReviewNext = { kind: 'next'; id: string } | { kind: 'blocked' } | { kind: 'finish' };

export interface ReviewStep {
  /** Who Previous goes to; `null` on the first person. */
  previous: string | null;
  next: ReviewNext;
}

/** Where the two buttons of the sheet lead from the current person. */
export function reviewStep(ids: string[], done: ReadonlySet<string>, current: string): ReviewStep {
  const position = ids.indexOf(current);
  const previous = ids[position - 1] ?? null;
  // First, because it holds wherever they are: nobody goes past people they have already done.
  if (ids.every((id) => done.has(id))) return { previous, next: { kind: 'finish' } };
  const following = ids[position + 1];
  return { previous, next: following === undefined ? { kind: 'blocked' } : { kind: 'next', id: following } };
}

/**
 * The newest person of the list, whom Finish sends to the API. Not always the first: people who
 * arrive during the review join the end. Someone known only from the page's address has no date.
 */
export function newestInReview(list: { id: string; submittedAt?: string }[]): string | undefined {
  const [first, ...others] = list;
  return others.reduce(
    (newest, person) => ((person.submittedAt ?? '') > (newest?.submittedAt ?? '') ? person : newest),
    first,
  )?.id;
}

/** The total once one more person was opened. From the limit on the real number isn't known. */
export function totalAfterOpening(total: number): number {
  return total >= NEW_APPLICATIONS_COUNT_LIMIT ? total : Math.max(0, total - 1);
}
