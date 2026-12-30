'use client';

import {
  addArrivals,
  addNextRows,
  followAddress,
  missingRows,
  newestInReview,
  openCandidate,
  rateCandidate,
  replaceLists,
  reviewCount,
  reviewStepOf,
  seeEveryone,
  startOverviewReview,
  waitingShown,
  type AddressedCandidate,
  type CandidateRef,
  type ReviewList,
  type ReviewStep,
} from '@repo/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import {
  finishReview,
  markAllApplicationsSeen,
  openApplication,
  reloadApplications,
  type MarkAllSeenResult,
} from '@/app/actions/overview';
import { CandidateSheetHostProvider, type UnsavedWork } from '@/components/dashboard/candidates/candidate-sheet-host';
import { markBoardOutdated } from '@/components/dashboard/candidates/outdated-board';
import { RefreshWhenShownAgain } from '@/components/dashboard/overview/refresh-when-shown-again';
import { addressedCandidate, overviewHref, reviewHref } from '@/components/dashboard/overview/review-href';
import { toast } from '@/components/ui/toast';
import { callFailedMessage, GENERIC_FAILURE_MESSAGE } from '@/lib/action-failure';
import type { OverviewApplications } from '@/lib/dal';

interface Review {
  /** Whose sheet is open: who the address names. */
  open: AddressedCandidate | null;
  /** Which list Previous and Next walk through. */
  kind: ReviewList;
  step: ReviewStep;
  /** Whether the open person's Application has been on screen yet. */
  onScreen: boolean;
  /** Finish found nobody left; the sheet shows its last step. */
  caughtUp: boolean;
  /** How many people the Member went through. */
  count: number;
  /** Finish is checking for people who applied meanwhile. */
  checking: boolean;
  unsaved: ReadonlySet<UnsavedWork>;
  goTo: (id: string) => void;
  finish: () => void;
  /** The sheet starts to close: nothing still on its way may bring someone else into it. */
  leave: () => void;
  /** Takes the person out of the address, once the sheet has slid away. */
  close: () => void;
}

const ListsContext = createContext<OverviewApplications | null>(null);
const ReviewContext = createContext<Review | null>(null);
const MarkAllSeenContext = createContext<(() => Promise<MarkAllSeenResult>) | null>(null);

/** The application lists as they are now, without the people opened or rated since they were read. */
export function useOverviewLists(): OverviewApplications {
  const lists = useContext(ListsContext);
  if (!lists) throw new Error('useOverviewLists needs an OverviewReviewProvider.');
  return lists;
}

export function useReview(): Review {
  const review = useContext(ReviewContext);
  if (!review) throw new Error('useReview needs an OverviewReviewProvider.');
  return review;
}

/** "Mark all as seen": empties the New applications once the API has done it, or returns what went wrong. */
export function useMarkAllSeen(): () => Promise<MarkAllSeenResult> {
  const markAllSeen = useContext(MarkAllSeenContext);
  if (!markAllSeen) throw new Error('useMarkAllSeen needs an OverviewReviewProvider.');
  return markAllSeen;
}

/** For calls nobody waits for: all that still throws is a redirect to sign-in, which the router follows. */
const ignoreRedirect = () => {};

/**
 * The overview's application lists and the review in the sheet over them, kept in the browser. The
 * server sends the lists with the page; after that the Server Actions in app/actions/overview.ts read
 * only what changed, so opening people never reads the overview again. What each step does to the
 * lists is in `overview-review.ts` of @repo/shared.
 *
 * The calls behind opening someone, which nobody waits for, are not in a transition: React holds later transitions back until
 * an async one has ended (https://react.dev/reference/react/useTransition), so Next would wait for them.
 */
export function OverviewReviewProvider({
  companySlug,
  applications,
  children,
}: {
  companySlug: string;
  /** From the server, a new object each time the overview is read. */
  applications: OverviewApplications;
  children: ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidate = searchParams.get('candidate');
  const job = searchParams.get('job');
  const list = searchParams.get('list');
  const open = useMemo(() => addressedCandidate({ candidate, job, list }), [candidate, job, list]);
  const openId = open?.id ?? null;

  const [state, setState] = useState(() => startOverviewReview(applications, open));
  const [caughtUp, setCaughtUp] = useState(false);
  const [checking, startChecking] = useTransition();
  const [unsaved, setUnsaved] = useState<ReadonlySet<UnsavedWork>>(new Set());

  // Adjusted while rendering: https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [adopted, setAdopted] = useState(applications);
  if (adopted !== applications) {
    setAdopted(applications);
    setState((current) => replaceLists(current, applications));
  }
  const [followedId, setFollowedId] = useState(openId);
  if (followedId !== openId) {
    setFollowedId(openId);
    setState((current) => followAddress(current, open));
    setCaughtUp(false);
  }

  /** What is on screen, for the calls. Layout effects run before the Effects of the sheet's content. */
  const latest = useRef({ state, open });
  useLayoutEffect(() => {
    latest.current = { state, open };
  });
  /** Whose sheet is open or about to be; null when it closes or the Member leaves the page. */
  const heading = useRef(openId);
  useLayoutEffect(() => {
    heading.current = openId;
  }, [openId]);
  /** Whether something happened that the lists, as last read, can't show. */
  const outdated = useRef(false);
  useLayoutEffect(() => {
    outdated.current = false;
  }, [applications]);
  /** Everyone who was on screen, and those of them the API has yet to be told of. */
  const seen = useRef(new Set<string>());
  const unsent = useRef(new Map<string, string>());

  /** Makes a call that marks people as seen first; whom it could not mark goes with the next one. */
  const send = useCallback(
    async <Result extends { unmarked: string[] }>(
      call: (people: CandidateRef[]) => Promise<Result>,
    ): Promise<Result | { unmarked: string[]; formError: string; items?: undefined; applications?: undefined }> => {
      const people = Array.from(unsent.current, ([id, jobSlug]) => ({ id, jobSlug }));
      unsent.current.clear();
      const result = await call(people).catch((error: unknown) => ({
        unmarked: people.map(({ id }) => id),
        formError: callFailedMessage(error),
      }));
      for (const { id, jobSlug } of people) {
        if (result.unmarked.includes(id)) unsent.current.set(id, jobSlug);
      }
      return result;
    },
    [],
  );

  /**
   * Reads the two lists again. A failure is not shown: nobody asked for it, the lists still miss only
   * what others did, and the next occasion tries again.
   */
  const reload = useCallback(
    async ({ restart = false } = {}) => {
      outdated.current = false;
      const { applications: read, unmarked } = await send((people) => reloadApplications(companySlug, people));
      if (!read) {
        outdated.current = true;
        return;
      }
      // Still new for the API, so they are listed again and can be opened again.
      for (const id of unmarked) seen.current.delete(id);
      const options = { unmarked, restart: restart ? latest.current.open : undefined };
      setState((current) => replaceLists(current, read, options));
      return replaceLists(latest.current.state, read, options);
    },
    [companySlug, send],
  );

  const markAllSeen = useCallback(async (): Promise<MarkAllSeenResult> => {
    let result: MarkAllSeenResult;
    try {
      result = await markAllApplicationsSeen(companySlug);
    } catch (error) {
      // The action returns API failures, but a dropped connection or a server error still throws.
      return { formError: callFailedMessage(error) };
    }
    if (!result.ok) return result;
    setState(seeEveryone);
    // Whoever applied meanwhile, and an interviewer's list, which left out the people in the table.
    reload().catch(ignoreRedirect);
    return result;
  }, [companySlug, reload]);

  const onSeen = useCallback(
    (id: string, jobSlug: string) => {
      if (seen.current.has(id)) return;
      seen.current.add(id);
      unsent.current.set(id, jobSlug);
      outdated.current = true;
      setState((current) => openCandidate(current, id));

      const now = openCandidate(latest.current.state, id);
      const limit = missingRows(now);
      const next = limit > 0 && now.feed.last ? { after: now.feed.last, limit } : undefined;
      send((people) => openApplication(companySlug, people, next))
        .then(({ items }) => {
          // After a failure the table is short; the next one opened asks for both rows.
          if (items) setState((current) => addNextRows(current, items, limit));
        })
        .catch(ignoreRedirect);
    },
    [companySlug, send],
  );

  const onSaveAnswered = useCallback(
    (id: string, saved?: { rating: boolean }) => {
      markBoardOutdated();
      outdated.current = true;
      // For the exact current address Next.js fetches only the page again, which is the candidate: not
      // the layout with the lists. That is read from its source, not its docs, so check it after each
      // Next.js upgrade: `isSamePageNavigation` in
      // node_modules/next/dist/client/components/app-router-state.js, and render-tree.js.
      // Not when the Member is on their way to someone else: this would bring them back.
      if (heading.current === id) {
        startTransition(() => router.replace(window.location.href, { scroll: false }));
      }
      if (saved?.rating) setState((current) => rateCandidate(current, id));
      const { state: now, open: stillOpen } = latest.current;
      // After a Rating the next one waiting joins the list. And a sheet that closed before the answer
      // came did not know that the lists would be old.
      if (!stillOpen || (saved?.rating && now.review?.kind === 'rating')) reload().catch(ignoreRedirect);
    },
    [router, reload],
  );

  const reportUnsaved = useCallback((work: UnsavedWork, isUnsaved: boolean) => {
    setUnsaved((current) => {
      if (current.has(work) === isUnsaved) return current;
      const next = new Set(current);
      if (isUnsaved) next.add(work);
      else next.delete(work);
      return next;
    });
  }, []);

  const onLeave = useCallback(() => {
    heading.current = null;
  }, []);

  const host = useMemo(
    () => ({ onSeen, onSaveAnswered, reportUnsaved, onLeave }),
    [onSeen, onSaveAnswered, reportUnsaved, onLeave],
  );

  // The sheet was closed, by its button or by browser Back.
  useEffect(() => {
    if (openId === null && outdated.current) reload().catch(ignoreRedirect);
  }, [openId, reload]);

  function show({ id, jobSlug }: CandidateRef, list: ReviewList) {
    heading.current = id;
    // Replaced, so that browser Back closes the sheet instead of walking back through everyone.
    router.replace(reviewHref(companySlug, { id, jobSlug, list }), { scroll: false });
  }

  const kind = state.review?.kind ?? 'new';

  function goTo(id: string) {
    const person = state.review?.people.find((other) => other.id === id);
    if (person) show(person, kind);
  }

  function finish() {
    const { review } = state;
    if (!review || !openId) return;
    startChecking(async () => {
      let next: CandidateRef | undefined;
      if (review.kind === 'new') {
        const newestId = newestInReview(review.people) ?? openId;
        const { items, formError } = await send((people) => finishReview(companySlug, people, newestId));
        const arrived = items?.find(({ id }) => !seen.current.has(id));
        // Only people already opened: the API could not mark them, so nobody knows what else is new.
        if (!items || (items.length > 0 && !arrived)) {
          toast.add({
            type: 'error',
            title: "Couldn't check for new applications",
            description: formError ?? GENERIC_FAILURE_MESSAGE,
          });
          return;
        }
        setState((current) => addArrivals(current, items));
        next = arrived && { id: arrived.id, jobSlug: arrived.job.slug };
      } else {
        const read = await reload();
        if (!read) {
          toast.add({
            type: 'error',
            title: "Couldn't check for more candidates",
            description: GENERIC_FAILURE_MESSAGE,
          });
          return;
        }
        next = read.review?.people.find(({ id }) => !read.rated.has(id));
      }
      // They went elsewhere while it was checking.
      if (heading.current !== openId) return;
      if (next) show(next, kind);
      else setCaughtUp(true);
    });
  }

  function close() {
    router.replace(overviewHref(companySlug), { scroll: false });
  }

  const lists = useMemo(
    () => ({ newApplications: state.feed, waitingForRating: waitingShown(state) }),
    [state],
  );
  const review: Review = {
    open,
    kind,
    step: reviewStepOf(state, openId ?? ''),
    onScreen: openId !== null && state.opened.has(openId),
    caughtUp,
    count: reviewCount(state),
    checking,
    unsaved,
    goTo,
    finish,
    leave: onLeave,
    close,
  };

  return (
    <CandidateSheetHostProvider value={host}>
      <ListsContext.Provider value={lists}>
        <MarkAllSeenContext.Provider value={markAllSeen}>
          <ReviewContext.Provider value={review}>
            {children}
            <RefreshWhenShownAgain
              payload={applications}
              onShownAgain={() => reload({ restart: true }).catch(ignoreRedirect)}
            />
          </ReviewContext.Provider>
        </MarkAllSeenContext.Provider>
      </ListsContext.Provider>
    </CandidateSheetHostProvider>
  );
}
