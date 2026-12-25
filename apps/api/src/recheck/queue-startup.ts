import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { MatchScoringProcessor } from '../embedding-match/match-scoring.processor.js';
import { MatchScoringQueue } from '../embedding-match/match-scoring.queue.js';
import { RECHECK_QUEUE } from './recheck.constants.js';
import { RecheckProcessor } from './recheck.processor.js';
import type { RecheckJobData } from './recheck.service.js';

/**
 * How long each connection gets. BullMQ's wait has no limit of its own: a refused connection
 * rejects at once, but a host that accepts and never answers, or a migration lock held elsewhere,
 * would hold the boot for good. 30 s leaves room for a suspended database to wake and for BullMQ's
 * first migration, and is well inside the 120 s the startup probe allows (docs/deploy.md).
 */
export const QUEUE_STARTUP_TIMEOUT_MS = 30_000;

/**
 * Stops the boot when the background queue cannot be reached (ADR-0007). BullMQ keeps the result
 * of its first connection for good (`waitUntilReady` in
 * node_modules/bullmq/dist/esm/postgres/postgres-connection.js), so an instance that missed it
 * would never queue or run a job again, silently. The host starts a new instance instead.
 *
 * `onApplicationBootstrap` is the hook because @nestjs/bullmq creates the workers in
 * `onModuleInit`, and `app.listen()` runs every bootstrap hook before it opens the port.
 * It waits on the instances the API works with, Layer 3 on or off. The health check's Re-check
 * queue is a separate connection, which the startup probe asks itself.
 */
@Injectable()
export class QueueStartup implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(RECHECK_QUEUE) private readonly recheckQueue: Queue<RecheckJobData>,
    private readonly matchScoringQueue: MatchScoringQueue,
    private readonly recheckProcessor: RecheckProcessor,
    private readonly matchScoringProcessor: MatchScoringProcessor,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await Promise.all([
      connected('Re-check queue', this.recheckQueue.waitUntilReady()),
      connected('match scoring queue', this.matchScoringQueue.waitUntilReady()),
      connected('Re-check worker', this.recheckProcessor.worker.waitUntilReady()),
      connected('match scoring worker', this.matchScoringProcessor.worker.waitUntilReady()),
    ]);
  }
}

/** Resolves when `ready` does; rejects naming the part when it fails or takes too long. */
async function connected(part: string, ready: Promise<unknown>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer in ${QUEUE_STARTUP_TIMEOUT_MS / 1000} seconds`)),
      QUEUE_STARTUP_TIMEOUT_MS,
    );
  });
  try {
    await Promise.race([ready, timeout]);
  } catch (error) {
    throw new Error(`The API cannot start: the ${part} did not connect (${reason(error)})`, { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

/** A refused `localhost` is an AggregateError with an empty message, so its code is used. */
function reason(error: unknown): string {
  const { message, code } = error as { message?: string; code?: string };
  return message || code || String(error);
}
