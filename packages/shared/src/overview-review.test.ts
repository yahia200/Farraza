import { describe, expect, it } from 'vitest';
import {
  addArrivals,
  addNextRows,
  followAddress,
  missingRows,
  openCandidate,
  rateCandidate,
  replaceLists,
  reviewCount,
  reviewStepOf,
  seeEveryone,
  startOverviewReview,
  waitingShown,
} from './overview-review.js';

/** Applications a day apart; a higher number is newer. */
const rows = (...numbers: number[]) =>
  numbers.map((n) => ({
    id: `a${n}`,
    submittedAt: `2026-02-${String(n).padStart(2, '0')}T09:00:00.000Z`,
    job: { slug: 'engineer' },
  }));
const down = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, index) => from - index);
const ids = (list: { id: string }[] = []) => list.map(({ id }) => id);
const at = (n: number, list: 'new' | 'rating' = 'new') => ({ id: `a${n}`, jobSlug: 'engineer', list });

/** 12 New applications: the 10 newest listed, two behind them. */
const twelve = () => startOverviewReview({ newApplications: { items: rows(...down(12, 3)), total: 12 } }, null);

describe('the New applications table', () => {
  it('loses the person opened, and the next one takes the last place', () => {
    let state = openCandidate(followAddress(twelve(), at(12)), 'a12');

    expect(ids(state.feed.items)).toEqual(ids(rows(...down(11, 3))));
    expect(state.feed.total).toBe(11);
    expect(state.feed.last).toBe('a3');
    expect(missingRows(state)).toBe(1);

    state = addNextRows(state, rows(2), 1);
    expect(ids(state.feed.items)).toEqual(ids(rows(...down(11, 2))));
    expect(state.feed.last).toBe('a2');
    expect(missingRows(state)).toBe(0);
  });

  it('asks for both rows after a read that failed', () => {
    let state = openCandidate(followAddress(twelve(), at(12)), 'a12');
    state = openCandidate(followAddress(state, at(11)), 'a11');

    expect(missingRows(state)).toBe(2);
    expect(ids(addNextRows(state, rows(2, 1), 2).feed.items)).toEqual(ids(rows(...down(10, 1))));
  });

  it('lists nobody twice when two quick opens asked for rows after the same person', () => {
    let state = openCandidate(followAddress(twelve(), at(12)), 'a12');
    state = openCandidate(followAddress(state, at(11)), 'a11');
    state = addNextRows(state, rows(2), 1);
    state = addNextRows(state, rows(2, 1), 2);

    expect(ids(state.feed.items)).toEqual(ids(rows(...down(10, 1))));
    expect(ids(state.review?.people)).toEqual(ids(rows(...down(12, 1))));
  });

  it('asks for nothing when everyone is listed, or once fewer rows came than were asked for', () => {
    const three = startOverviewReview({ newApplications: { items: rows(3, 2, 1), total: 3 } }, null);
    expect(missingRows(openCandidate(followAddress(three, at(3)), 'a3'))).toBe(0);

    let state = openCandidate(followAddress(twelve(), at(12)), 'a12');
    state = addNextRows(state, [], 1);
    state = openCandidate(followAddress(state, at(11)), 'a11');
    expect(missingRows(state)).toBe(0);
  });

  it('does not take back someone opened by a link before their row was read', () => {
    let state = openCandidate(followAddress(twelve(), at(2)), 'a2');
    expect(state.feed.total).toBe(12);

    state = openCandidate(followAddress(state, at(12)), 'a12');
    state = addNextRows(state, rows(2), 1);

    expect(ids(state.feed.items)).not.toContain('a2');
    expect(state.feed.last).toBe('a2');
    expect(missingRows(state)).toBe(1);
  });

  it('is empty once everyone is marked as seen, and asks for no more rows', () => {
    const state = seeEveryone(twelve());

    expect(state.feed).toEqual({ items: [], total: 0, more: false });
    expect(missingRows(state)).toBe(0);
  });

  it('lists who applied after everyone was marked as seen', () => {
    const state = replaceLists(seeEveryone(twelve()), { newApplications: { items: rows(13), total: 1 } });

    expect(ids(state.feed.items)).toEqual(['a13']);
    expect(state.feed.total).toBe(1);
  });

  it('counts someone down once, however often they are opened', () => {
    const state = openCandidate(openCandidate(twelve(), 'a12'), 'a12');
    expect(state.feed.total).toBe(11);
  });
});

describe('the list behind Previous and Next', () => {
  it('is the table as it was at the click, and grows with it', () => {
    let state = followAddress(twelve(), at(10));
    expect(reviewStepOf(state, 'a10')).toEqual({ previous: 'a11', next: { kind: 'next', id: 'a9' } });

    state = addNextRows(openCandidate(state, 'a10'), rows(2), 1);
    expect(ids(state.review?.people)).toEqual(ids(rows(...down(12, 2))));
  });

  it('stays while the address moves within it, and ends when the sheet closes', () => {
    const state = openCandidate(followAddress(twelve(), at(12)), 'a12');

    expect(followAddress(state, at(11)).review?.people).toBe(state.review?.people);
    expect(followAddress(state, null).review).toBeNull();
  });

  it('counts the person on screen as opened, so the last one offers Finish', () => {
    let state = startOverviewReview({ newApplications: { items: rows(2, 1), total: 2 } }, at(2));
    state = followAddress(openCandidate(state, 'a2'), at(1));

    expect(reviewStepOf(state, 'a1')).toEqual({ previous: 'a2', next: { kind: 'finish' } });
  });

  it('starts over without the people opened, the one in the address first', () => {
    let state = openCandidate(followAddress(twelve(), at(12)), 'a12');
    state = openCandidate(followAddress(state, at(11)), 'a11');

    const again = replaceLists(state, { newApplications: { items: rows(...down(10, 1)), total: 10 } }, { restart: at(11) });

    expect(ids(again.review?.people)).toEqual(ids(rows(11, ...down(10, 1))));
  });
});

describe('lists read again', () => {
  it('leave out someone opened while the read was on its way', () => {
    const state = openCandidate(followAddress(twelve(), at(12)), 'a12');

    const again = replaceLists(state, { newApplications: { items: rows(...down(12, 3)), total: 12 } });

    expect(ids(again.feed.items)).not.toContain('a12');
    expect(again.feed.total).toBe(11);
  });

  it('show someone again whom the API could not mark as seen', () => {
    const state = openCandidate(followAddress(twelve(), at(12)), 'a12');

    const again = replaceLists(
      state,
      { newApplications: { items: rows(...down(12, 3)), total: 12 } },
      { unmarked: ['a12'] },
    );

    expect(ids(again.feed.items)).toContain('a12');
    expect(again.feed.total).toBe(12);
  });
});

describe('addArrivals', () => {
  const finished = () =>
    openCandidate(startOverviewReview({ newApplications: { items: rows(1), total: 1 } }, at(1)), 'a1');

  it('lists who applied during the review, in the table and after everyone else', () => {
    const state = addArrivals(finished(), rows(3, 2));

    expect(ids(state.feed.items)).toEqual(['a3', 'a2']);
    expect(state.feed.total).toBe(2);
    expect(ids(state.review?.people)).toEqual(['a1', 'a3', 'a2']);
    expect(reviewStepOf(state, 'a1').next).toEqual({ kind: 'next', id: 'a3' });
  });

  it('leaves out someone opened whom the API could not mark as seen', () => {
    const state = addArrivals(finished(), rows(2, 1));

    expect(ids(state.feed.items)).toEqual(['a2']);
    expect(state.feed.total).toBe(1);
  });

  it('keeps asking for rows when as many came as can', () => {
    let state = addArrivals(finished(), rows(...down(20, 11)));
    state = openCandidate(followAddress(state, at(20)), 'a20');

    expect(missingRows(state)).toBe(1);
  });
});

describe('Waiting for your rating', () => {
  const lists = (newOnes: number[], waiting: number[], total = waiting.length) => ({
    newApplications: { items: rows(...newOnes), total: newOnes.length },
    waitingForRating: { items: rows(...waiting), total },
  });

  it('leaves out who is in the New applications table', () => {
    const state = startOverviewReview(lists([5, 4], [1, 4], 7), null);

    expect(waitingShown(state)).toEqual({ items: rows(1), total: 6 });
  });

  it('is undefined for a role that has no such list', () => {
    expect(waitingShown(twelve())).toBeUndefined();
  });

  it('has its own list, where someone is done once rated and not when opened', () => {
    let state = startOverviewReview(lists([9], [1, 2]), at(1, 'rating'));
    expect(ids(state.review?.people)).toEqual(['a1', 'a2']);

    state = followAddress(openCandidate(state, 'a1'), at(2, 'rating'));
    expect(reviewStepOf(openCandidate(state, 'a2'), 'a2').next).toEqual({ kind: 'blocked' });

    state = rateCandidate(rateCandidate(state, 'a1'), 'a2');
    expect(reviewStepOf(state, 'a2').next).toEqual({ kind: 'finish' });
    expect(reviewCount(state)).toBe(2);
    expect(waitingShown(state)).toEqual({ items: [], total: 0 });
  });

  it('brings in the next person when the lists are read again after a Rating', () => {
    let state = rateCandidate(startOverviewReview(lists([], [1, 2], 3), at(1, 'rating')), 'a1');
    expect(waitingShown(state)?.total).toBe(2);

    state = replaceLists(state, lists([], [2, 3]));

    expect(ids(state.review?.people)).toEqual(['a1', 'a2', 'a3']);
  });

  it('gives the people of a list read again to the review of that list only', () => {
    const next = lists([10, 9], [1]);
    const reviewingNew = replaceLists(startOverviewReview(lists([9], [1]), at(9)), next);

    const rating = replaceLists(startOverviewReview(lists([9], [1]), at(1, 'rating')), next);

    expect(ids(reviewingNew.review?.people)).toEqual(['a9', 'a10']);
    expect(ids(rating.review?.people)).toEqual(['a1']);
  });

  it('goes on with the others when it starts over at someone rated before', () => {
    // A reload: the address still names a1, whom the API no longer lists.
    const state = startOverviewReview(lists([9], [2, 3]), at(1, 'rating'));

    expect(ids(state.review?.people)).toEqual(['a1', 'a2', 'a3']);
    expect(reviewStepOf(state, 'a1')).toEqual({ previous: null, next: { kind: 'next', id: 'a2' } });
    const rated = rateCandidate(rateCandidate(state, 'a2'), 'a3');
    expect(reviewStepOf(rated, 'a3').next).toEqual({ kind: 'finish' });
  });

  it('does not take over a review of New applications that starts over at someone who also waits', () => {
    const state = startOverviewReview(lists([9, 8], [1, 2]), at(1, 'new'));

    expect(ids(state.review?.people)).toEqual(['a1', 'a9', 'a8']);
  });

  it('gives a role without the list a review of New applications', () => {
    const state = startOverviewReview({ newApplications: { items: rows(9), total: 1 } }, at(1, 'rating'));

    expect(state.review?.kind).toBe('new');
    expect(ids(state.review?.people)).toEqual(['a1', 'a9']);
  });
});

describe('reviewCount', () => {
  it('counts who was opened in this review only', () => {
    let state = openCandidate(followAddress(twelve(), at(12)), 'a12');
    state = followAddress(state, null);
    state = openCandidate(followAddress(state, at(11)), 'a11');
    state = openCandidate(followAddress(state, at(10)), 'a10');

    expect(reviewCount(state)).toBe(2);
  });
});
