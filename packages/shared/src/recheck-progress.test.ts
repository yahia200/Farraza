import { describe, expect, it } from 'vitest';
import { nextPoll, parseRecheckStatus, recheckButton } from './recheck-progress.js';

/** The Re-check control's logic (.scratch/keyword-match, ticket 08). Seam: these three functions. */
const idle = { state: 'idle', lastRun: null, count: 7 } as const;
const running = { state: 'running', processed: 12, total: 40 } as const;

describe('recheckButton', () => {
  it('shows the count when idle and is enabled above zero', () => {
    expect(recheckButton({ status: idle, starting: false })).toEqual({
      label: 'Re-check 7',
      disabled: false,
      running: false,
    });
  });

  it('is disabled at zero', () => {
    expect(recheckButton({ status: { ...idle, count: 0 }, starting: false })).toMatchObject({
      label: 'Re-check 0',
      disabled: true,
    });
  });

  it('shows progress and is disabled while a run is active', () => {
    expect(recheckButton({ status: running, starting: false })).toEqual({
      label: 'Re-checking… 12 / 40',
      disabled: true,
      running: true,
    });
  });

  it('is disabled while the start request is in flight', () => {
    expect(recheckButton({ status: idle, starting: true })).toMatchObject({ disabled: true });
  });

  it('is disabled until the status is known', () => {
    expect(recheckButton({ status: null, starting: false })).toMatchObject({
      label: 'Re-check',
      disabled: true,
    });
  });
});

describe('nextPoll', () => {
  it('keeps polling while the run is going', () => {
    expect(nextPoll({ ok: true, status: running })).toEqual({ keepPolling: true, status: running });
  });

  it('stops when the run is idle', () => {
    expect(nextPoll({ ok: true, status: idle })).toEqual({ keepPolling: false, status: idle });
  });

  it('stops on an error and carries the message, so there is no loop', () => {
    expect(nextPoll({ ok: false, message: 'Nope' })).toEqual({ keepPolling: false, error: 'Nope' });
  });
});

describe('parseRecheckStatus', () => {
  it('accepts the API shapes', () => {
    expect(parseRecheckStatus({ state: 'running', processed: 1, total: 3 })).toEqual({
      state: 'running',
      processed: 1,
      total: 3,
    });
    const finished = { state: 'idle', lastRun: { finishedAt: null, processed: 2, failed: true }, count: 3 };
    expect(parseRecheckStatus(finished)).toEqual(finished);
    expect(parseRecheckStatus({ state: 'idle', lastRun: null, count: 7 })).toEqual(idle);
  });

  it('refuses anything else', () => {
    expect(parseRecheckStatus({ state: 'weird' })).toBeNull();
    expect(parseRecheckStatus({ state: 'idle', lastRun: null })).toBeNull();
    expect(parseRecheckStatus(null)).toBeNull();
    expect(parseRecheckStatus({ state: 'running', processed: '1', total: 3 })).toBeNull();
  });
});
