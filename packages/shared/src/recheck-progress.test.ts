import { describe, expect, it } from 'vitest';
import {
  afterBatch,
  parseRecheckBatchAnswer,
  parseRecheckCount,
  recheckBatchSchema,
  recheckButton,
  startRun,
  type RecheckRunning,
} from './recheck-progress.js';

/** The Re-check control's logic (.scratch/workers-ai, ticket 03). Seam: the functions imported above. */
const CURSOR = '018f3c1e-0000-4000-8000-000000000001';
const idle = { state: 'idle', count: 7, paused: false } as const;
const running: RecheckRunning = { state: 'running', processed: 12, total: 40, after: CURSOR, version: 3 };

describe('recheckButton', () => {
  it('shows the count when idle and is enabled above zero', () => {
    expect(recheckButton(idle)).toEqual({
      label: 'Re-check 7',
      disabled: false,
      running: false,
      help: 'Brings candidates not yet checked against the saved requirements up to date.',
    });
  });

  it('is disabled at zero, with the reason', () => {
    expect(recheckButton({ ...idle, count: 0 })).toMatchObject({
      label: 'Re-check 0',
      disabled: true,
      reason: 'No candidates are waiting to be checked.',
    });
  });

  it('shows progress while running, is disabled and asks to keep the page open', () => {
    expect(recheckButton(running)).toEqual({
      label: 'Re-checking… 12 / 40',
      disabled: true,
      running: true,
      help: 'Checking candidates against the saved requirements. Keep this page open until it finishes.',
    });
  });

  it('is disabled with the reason when scoring is paused and no keyword check is left', () => {
    // No number: "0" would say that nobody is waiting, and the ones waiting for a score are.
    expect(recheckButton({ state: 'idle', count: 0, paused: true })).toMatchObject({
      label: 'Re-check',
      disabled: true,
      running: false,
      reason: 'Scoring limit reached for today. Try again tomorrow.',
    });
  });

  it('stays usable for the keyword checks while scoring is paused', () => {
    const button = recheckButton({ state: 'idle', count: 4, paused: true });
    expect(button).toMatchObject({ label: 'Re-check 4', disabled: false });
    expect(button.reason).toBeUndefined();
  });

  it('is disabled until the count is known', () => {
    expect(recheckButton(null)).toMatchObject({ label: 'Re-check', disabled: true, running: false });
  });
});

describe('startRun', () => {
  it('starts at the beginning, with the count as the total', () => {
    expect(startRun(idle)).toEqual({ state: 'running', processed: 0, total: 7, after: null, version: null });
  });
});

describe('afterBatch', () => {
  it('asks for the next batch while Applications are left, and says where to continue', () => {
    const answer = { done: false, processed: 5, after: CURSOR, version: 3, left: 23 } as const;
    expect(afterBatch(running, { ok: true, answer })).toEqual({
      next: 'ask',
      state: { state: 'running', processed: 17, total: 40, after: CURSOR, version: 3 },
    });
  });

  it('follows a start over on a newer version: the total grows', () => {
    const answer = { done: false, processed: 1, after: null, version: 4, left: 40 } as const;
    expect(afterBatch(running, { ok: true, answer })).toEqual({
      next: 'ask',
      state: { state: 'running', processed: 13, total: 53, after: null, version: 4 },
    });
  });

  it('ends idle with the new count when the run is done', () => {
    const answer = { done: true, processed: 28, count: 2, paused: false } as const;
    expect(afterBatch(running, { ok: true, answer })).toEqual({
      next: 'finished',
      state: { state: 'idle', count: 2, paused: false },
    });
  });

  it('ends without a "finished" when the scoring limit was reached', () => {
    const answer = { done: true, processed: 3, count: 0, paused: true } as const;
    expect(afterBatch(running, { ok: true, answer })).toEqual({
      next: 'paused',
      state: { state: 'idle', count: 0, paused: true },
    });
  });

  it('stops on a failed request and carries the message, so there is no loop', () => {
    expect(afterBatch(running, { ok: false, message: 'Nope' })).toEqual({
      next: 'failed',
      state: null,
      error: 'Nope',
    });
  });
});

describe('recheckBatchSchema', () => {
  it('takes the place where the last batch stopped, or nulls for a new run', () => {
    expect(recheckBatchSchema.parse({ after: null, version: null })).toEqual({ after: null, version: null });
    expect(recheckBatchSchema.parse({ after: CURSOR, version: 3 })).toEqual({ after: CURSOR, version: 3 });
  });

  it.each([
    {},
    { after: null },
    { after: 'a1', version: 3 },
    { after: null, version: 1.5 },
    { after: null, version: 2 ** 31 },
    { after: null, version: null, extra: true },
  ])('refuses %j', (body) => {
    expect(recheckBatchSchema.safeParse(body).success).toBe(false);
  });
});

describe('reading the API answers', () => {
  it('accepts the shapes of both routes', () => {
    expect(parseRecheckCount({ count: 7, paused: false })).toEqual({ count: 7, paused: false });
    const more = { done: false, processed: 1, after: null, version: 2, left: 3 };
    expect(parseRecheckBatchAnswer(more)).toEqual(more);
    const last = { done: true, processed: 0, count: 0, paused: true };
    expect(parseRecheckBatchAnswer(last)).toEqual(last);
  });

  it('refuses anything else', () => {
    expect(parseRecheckCount({ count: 7 })).toBeNull();
    expect(parseRecheckCount(null)).toBeNull();
    expect(parseRecheckBatchAnswer({ done: false, processed: 1 })).toBeNull();
    expect(parseRecheckBatchAnswer({ done: true, processed: '1', count: 0, paused: false })).toBeNull();
    expect(parseRecheckBatchAnswer(null)).toBeNull();
  });
});
