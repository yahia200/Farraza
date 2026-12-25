import type { Queue } from 'bullmq';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScoreTarget } from '../embedding-match/embedding-match.js';
import type { MatchScoringProcessor } from '../embedding-match/match-scoring.processor.js';
import { MatchScoringQueue } from '../embedding-match/match-scoring.queue.js';
import { QUEUE_STARTUP_TIMEOUT_MS, QueueStartup } from './queue-startup.js';
import type { RecheckProcessor } from './recheck.processor.js';
import type { RecheckJobData } from './recheck.service.js';

// An instance that misses its first queue connection never recovers (ADR-0007), so the boot must
// fail when any one of the two queues and two workers does. The real connections are a manual run.

const PARTS = ['Re-check queue', 'match scoring queue', 'Re-check worker', 'match scoring worker'] as const;
type Part = (typeof PARTS)[number];

const ready = () => Promise.resolve();
const never = () => new Promise<void>(() => undefined);

/** The check over four connections that are all ready, except the ones overridden. */
function startup(overrides: Partial<Record<Part, () => Promise<unknown>>> = {}) {
  const connection = (part: Part) => ({ waitUntilReady: overrides[part] ?? ready });
  return new QueueStartup(
    connection('Re-check queue') as unknown as Queue<RecheckJobData>,
    // A null embedder: Layer 3 off, as in production. Its queue and worker still have to connect.
    new MatchScoringQueue(connection('match scoring queue') as unknown as Queue<ScoreTarget>, null),
    { worker: connection('Re-check worker') } as unknown as RecheckProcessor,
    { worker: connection('match scoring worker') } as unknown as MatchScoringProcessor,
  );
}

describe('waiting for the queue at startup', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets the API start when both queues and both workers are connected', async () => {
    await expect(startup().onApplicationBootstrap()).resolves.toBeUndefined();
  });

  it.each(PARTS)('stops the boot when the %s fails to connect, and names it', async (part) => {
    const check = startup({ [part]: () => Promise.reject(new Error('connect ECONNREFUSED')) });

    await expect(check.onApplicationBootstrap()).rejects.toThrow(
      `The API cannot start: the ${part} did not connect (connect ECONNREFUSED)`,
    );
  });

  it.each(PARTS)('stops the boot when the %s never answers', async (part) => {
    vi.useFakeTimers();
    const boot = startup({ [part]: never }).onApplicationBootstrap();
    const outcome = expect(boot).rejects.toThrow(`the ${part} did not connect (no answer in 30 seconds)`);

    await vi.advanceTimersByTimeAsync(QUEUE_STARTUP_TIMEOUT_MS);
    await outcome;
  });

  it('gives the code when the error has no message, as for a refused localhost', async () => {
    // Node tries ::1 and 127.0.0.1 and reports both failures as one AggregateError with no message.
    const refused = Object.assign(new AggregateError([]), { code: 'ECONNREFUSED' });
    const check = startup({ 'Re-check queue': () => Promise.reject(refused) });

    await expect(check.onApplicationBootstrap()).rejects.toThrow('did not connect (ECONNREFUSED)');
  });

  it('leaves no timer running after a successful start', async () => {
    vi.useFakeTimers();
    await startup().onApplicationBootstrap();
    expect(vi.getTimerCount()).toBe(0);
  });
});
