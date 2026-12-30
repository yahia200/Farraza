import { describe, expect, it } from 'vitest';
import { joinReview, newestInReview, reviewStep, startReview, totalAfterOpening } from './review-list.js';

const people = (...ids: string[]) => ids.map((id) => ({ id }));
const idsOf = (list: { id: string }[]) => list.map(({ id }) => id);

describe('startReview', () => {
  it('keeps the order of the table when the person clicked is in it', () => {
    expect(idsOf(startReview(people('a', 'b', 'c'), { id: 'b' }))).toEqual(['a', 'b', 'c']);
  });

  it('puts someone who is no longer listed first, as after a reload', () => {
    expect(idsOf(startReview(people('b', 'c'), { id: 'a' }))).toEqual(['a', 'b', 'c']);
  });
});

describe('joinReview', () => {
  it('adds late arrivals at the end, in their order', () => {
    expect(idsOf(joinReview(people('a', 'b'), people('d', 'c')))).toEqual(['a', 'b', 'd', 'c']);
  });

  it('skips who is already listed, and repeats among the arrivals', () => {
    expect(idsOf(joinReview(people('a', 'b'), people('b', 'c', 'c')))).toEqual(['a', 'b', 'c']);
  });

  it('gives the same list back when nobody is new', () => {
    const list = people('a', 'b');
    expect(joinReview(list, people('a'))).toBe(list);
  });
});

describe('reviewStep', () => {
  const step = (current: string, ...done: string[]) => reviewStep(['a', 'b', 'c'], new Set(done), current);

  it('goes to the next person while others follow', () => {
    expect(step('a', 'a')).toEqual({ previous: null, next: { kind: 'next', id: 'b' } });
  });

  it('starts in the middle with the people above still reachable', () => {
    expect(step('b', 'b')).toEqual({ previous: 'a', next: { kind: 'next', id: 'c' } });
  });

  it('is blocked on the last person while someone before them is left', () => {
    expect(step('c', 'b', 'c')).toEqual({ previous: 'b', next: { kind: 'blocked' } });
  });

  it('finishes on the last person when nobody is left', () => {
    expect(step('c', 'a', 'b', 'c')).toEqual({ previous: 'b', next: { kind: 'finish' } });
  });

  it('finishes at the top too, once everyone is opened', () => {
    expect(step('a', 'a', 'b', 'c')).toEqual({ previous: null, next: { kind: 'finish' } });
  });

  it('still goes on from someone opened when a later one is not', () => {
    expect(step('a', 'a', 'b')).toEqual({ previous: null, next: { kind: 'next', id: 'b' } });
  });

  it('has nowhere to go back to and finishes with one person only', () => {
    expect(reviewStep(['a'], new Set(['a']), 'a')).toEqual({ previous: null, next: { kind: 'finish' } });
  });

  it('goes on again when someone arrives after everyone was opened', () => {
    const list = joinReview(people('a', 'b'), people('c'));
    expect(reviewStep(idsOf(list), new Set(['a', 'b']), 'b')).toEqual({ previous: 'a', next: { kind: 'next', id: 'c' } });
  });
});

describe('newestInReview', () => {
  it('finds the newest, who is at the end when they arrived during the review', () => {
    const list = [
      { id: 'second', submittedAt: '2026-02-02T09:00:00.000Z' },
      { id: 'first', submittedAt: '2026-02-01T09:00:00.000Z' },
      { id: 'late', submittedAt: '2026-02-03T09:00:00.000Z' },
    ];
    expect(newestInReview(list)).toBe('late');
  });

  it('passes over someone known only from the address, unless they are alone', () => {
    const fromAddress = { id: 'shared' };
    expect(newestInReview([fromAddress, { id: 'listed', submittedAt: '2026-02-01T09:00:00.000Z' }])).toBe('listed');
    expect(newestInReview([fromAddress])).toBe('shared');
  });
});

describe('totalAfterOpening', () => {
  it('goes down by one, and never below zero', () => {
    expect(totalAfterOpening(12)).toBe(11);
    expect(totalAfterOpening(0)).toBe(0);
  });

  it('stays where counting stopped, because "99+" can be any number', () => {
    expect(totalAfterOpening(99)).toBe(98);
    expect(totalAfterOpening(100)).toBe(100);
  });
});
