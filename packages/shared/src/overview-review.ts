import { NEW_APPLICATIONS_SHOWN } from './applications.js';
import { joinReview, reviewStep, startReview, totalAfterOpening, type ReviewStep } from './review-list.js';

/**
 * The application lists of the company overview and the review going on in the sheet over it, as the
 * browser keeps them (.scratch/new-applications-feed/spec.md). Every function returns the new state;
 * the web app calls the API and hands in what came back.
 */

/** A row of either list, as far as this needs it. */
export interface ListedApplication {
  id: string;
  submittedAt: string;
  job: { slug: string };
}

interface List<Row> {
  items: Row[];
  total: number;
}

export interface ApplicationLists<New extends ListedApplication, Waiting extends ListedApplication> {
  newApplications: List<New>;
  /** Interviewers only. */
  waitingForRating?: List<Waiting>;
}

/** Which list Previous and Next walk through. */
export type ReviewList = 'new' | 'rating';

/** What it takes to find someone's Application in the API. */
export interface CandidateRef {
  id: string;
  jobSlug: string;
}

/** Who the page's address opens, and the list they were opened from. */
export interface AddressedCandidate extends CandidateRef {
  list: ReviewList;
}

/** Someone in the list behind Previous and Next; no date when only the address named them. */
export interface ReviewPerson extends CandidateRef {
  submittedAt?: string;
}

export interface OverviewReview<New extends ListedApplication, Waiting extends ListedApplication> {
  feed: List<New> & {
    /** The last row ever listed, opened or not: the next rows come after it. */
    last?: string;
    /** Whether any can follow it. */
    more: boolean;
  };
  waiting?: List<Waiting>;
  /** Everyone opened, and everyone rated, since the overview was loaded. */
  opened: ReadonlySet<string>;
  rated: ReadonlySet<string>;
  /** Null while the sheet is closed. */
  review: { kind: ReviewList; people: ReviewPerson[] } | null;
}

const including = (ids: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...ids, id]);

const toPerson = ({ id, submittedAt, job }: ListedApplication): ReviewPerson => ({
  id,
  jobSlug: job.slug,
  submittedAt,
});

function without<Row extends ListedApplication, L extends List<Row>>(list: L, id: string, total: number): L {
  return list.items.some((row) => row.id === id)
    ? { ...list, items: list.items.filter((row) => row.id !== id), total }
    : list;
}

/** Waiting for your rating without the New applications table's people: nobody shows in both. */
export function waitingShown<New extends ListedApplication, Waiting extends ListedApplication>({
  feed,
  waiting,
}: OverviewReview<New, Waiting>): List<Waiting> | undefined {
  if (!waiting) return undefined;
  const isNew = new Set(feed.items.map(({ id }) => id));
  const items = waiting.items.filter(({ id }) => !isNew.has(id));
  return { items, total: waiting.total - (waiting.items.length - items.length) };
}

export function startOverviewReview<New extends ListedApplication, Waiting extends ListedApplication>(
  lists: ApplicationLists<New, Waiting>,
  open: AddressedCandidate | null,
): OverviewReview<New, Waiting> {
  const nobody: ReadonlySet<string> = new Set();
  return replaceLists(
    { feed: { items: [], total: 0, more: false }, opened: nobody, rated: nobody, review: null },
    lists,
    { restart: open },
  );
}

/**
 * Keeps the review in step with the address: a new one from the list it names, none when the sheet is
 * closed, and the same one while the address moves within it. The list can't be told from the lists as
 * read: someone rated, or opened, is in neither after a reload.
 */
export function followAddress<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
  open: AddressedCandidate | null,
): OverviewReview<New, Waiting> {
  if (!open) return { ...state, review: null };
  const waiting = waitingShown(state);
  // An address from an interviewer, opened by someone who has no such list.
  const kind = waiting ? open.list : 'new';
  if (state.review?.kind === kind && state.review.people.some(({ id }) => id === open.id)) return state;
  const rows: ListedApplication[] = kind === 'rating' ? (waiting?.items ?? []) : state.feed.items;
  const review = { kind, people: startReview(rows.map(toPerson), open) };
  // No longer waiting, so there is nothing left to do for them here.
  const isDone = kind === 'rating' && !rows.some(({ id }) => id === open.id);
  return { ...state, review, rated: isDone ? including(state.rated, open.id) : state.rated };
}

/** Someone's Application is on screen: they leave the New applications. */
export function openCandidate<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
  id: string,
): OverviewReview<New, Waiting> {
  return {
    ...state,
    opened: including(state.opened, id),
    feed: without<New, typeof state.feed>(state.feed, id, totalAfterOpening(state.feed.total)),
  };
}

/** "Mark all as seen" went through: nobody is New to this Member any more. */
export function seeEveryone<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
): OverviewReview<New, Waiting> {
  return { ...state, feed: { items: [], total: 0, more: false } };
}

/** The Member has rated someone: they leave Waiting for your rating. */
export function rateCandidate<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
  id: string,
): OverviewReview<New, Waiting> {
  const { waiting } = state;
  return {
    ...state,
    rated: including(state.rated, id),
    waiting: waiting && without<Waiting, typeof waiting>(waiting, id, waiting.total - 1),
  };
}

/** How many rows to ask for after `feed.last`: more than one only after a read that failed. */
export function missingRows<New extends ListedApplication, Waiting extends ListedApplication>({
  feed,
}: OverviewReview<New, Waiting>): number {
  return feed.more ? NEW_APPLICATIONS_SHOWN - feed.items.length : 0;
}

/** The rows after `feed.last` came back, for a read that asked for `asked` of them. */
export function addNextRows<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
  rows: New[],
  asked: number,
): OverviewReview<New, Waiting> {
  const { feed, opened } = state;
  const unopened = rows.filter(({ id }) => !opened.has(id));
  return joinPeople(
    {
      ...state,
      feed: {
        ...feed,
        items: joinReview(feed.items, unopened),
        last: rows.at(-1)?.id ?? feed.last,
        more: rows.length >= asked,
      },
    },
    'new',
    unopened,
  );
}

/** The answer of the check at the end: `rows` is every New application, up to the table's size. */
export function addArrivals<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
  rows: New[],
): OverviewReview<New, Waiting> {
  const more = rows.length >= NEW_APPLICATIONS_SHOWN;
  // Someone the API could not mark as seen is among them again.
  const arrivals = rows.filter(({ id }) => !state.opened.has(id));
  return joinPeople(
    {
      ...state,
      feed: {
        items: arrivals,
        total: more ? Math.max(state.feed.total, arrivals.length) : arrivals.length,
        last: rows.at(-1)?.id,
        more,
      },
    },
    'new',
    arrivals,
  );
}

/**
 * Both lists as just read. People opened since are left out, unless the API could not mark them as
 * seen (`unmarked`). The review goes on, with whoever joined its list at the end, or with `restart`
 * begins again from the new lists.
 */
export function replaceLists<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
  { newApplications: { items, total }, waitingForRating }: ApplicationLists<New, Waiting>,
  { unmarked = [], restart }: { unmarked?: string[]; restart?: AddressedCandidate | null } = {},
): OverviewReview<New, Waiting> {
  const opened = new Set([...state.opened].filter((id) => !unmarked.includes(id)));
  const read: OverviewReview<New, Waiting> = {
    ...state,
    opened,
    feed: { items, total, last: items.at(-1)?.id, more: total > items.length },
    waiting: waitingForRating,
  };
  const next = items.filter(({ id }) => opened.has(id)).reduce((left, { id }) => openCandidate(left, id), read);
  if (restart !== undefined) return followAddress({ ...next, review: null }, restart);
  return joinPeople(joinPeople(next, 'new', next.feed.items), 'rating', waitingShown(next)?.items ?? []);
}

/** Adds arrivals to a review of that list; another review has nothing to do with them. */
function joinPeople<New extends ListedApplication, Waiting extends ListedApplication>(
  state: OverviewReview<New, Waiting>,
  kind: ReviewList,
  arrivals: ListedApplication[],
): OverviewReview<New, Waiting> {
  const { review } = state;
  if (review?.kind !== kind) return state;
  return { ...state, review: { kind, people: joinReview(review.people, arrivals.map(toPerson)) } };
}

/** Where Previous and Next lead from the person on screen, who counts as opened. */
export function reviewStepOf<New extends ListedApplication, Waiting extends ListedApplication>(
  { review, opened, rated }: OverviewReview<New, Waiting>,
  current: string,
): ReviewStep {
  const ids = review?.people.map(({ id }) => id) ?? [];
  return reviewStep(ids, review?.kind === 'rating' ? rated : including(opened, current), current);
}

/** How many people the Member went through in this review. */
export function reviewCount<New extends ListedApplication, Waiting extends ListedApplication>({
  review,
  opened,
  rated,
}: OverviewReview<New, Waiting>): number {
  const done = review?.kind === 'rating' ? rated : opened;
  return review?.people.filter(({ id }) => done.has(id)).length ?? 0;
}
