import { z } from 'zod';

/**
 * Re-check as the open page drives it (.scratch/workers-ai, ticket 03): the bodies of the API's two
 * routes, the button, and what to do after each batch. Pure, so it is tested here (the web app has no
 * unit tests).
 *
 * A run is a chain of requests. Each does one batch and says where the next continues, so nothing
 * is kept on the server between them, and a run that was cut off leaves only work for the next one.
 */

/** Where the last batch stopped; both null for the first one. */
export const recheckBatchSchema = z.strictObject({
  /** The last Application done, or null to start at the beginning. */
  after: z.uuid().nullable(),
  /** The Requirements version `after` belongs to: on a newer one the run starts over. */
  version: z.int32().nonnegative().nullable(),
});
export type RecheckBatchInput = z.infer<typeof recheckBatchSchema>;

export const recheckCountSchema = z.object({
  /** The Applications a Re-check would work on now. While scoring is paused: keyword checks only. */
  count: z.number(),
  /** The scoring service's daily limit is used up. */
  paused: z.boolean(),
});
export type RecheckCount = z.infer<typeof recheckCountSchema>;

export const recheckBatchAnswerSchema = z.discriminatedUnion('done', [
  z.object({
    done: z.literal(false),
    /** How many Applications this batch did. */
    processed: z.number(),
    /** What the next request sends. */
    after: z.string().nullable(),
    version: z.number(),
    /** How many this run still has in front of it. */
    left: z.number(),
  }),
  // The run is over, so this carries what the count route would answer now.
  recheckCountSchema.extend({ done: z.literal(true), processed: z.number() }),
]);
export type RecheckBatchAnswer = z.infer<typeof recheckBatchAnswerSchema>;

/** The count from an untrusted response body, or `null` when it is not the API's shape. */
export function parseRecheckCount(value: unknown): RecheckCount | null {
  return recheckCountSchema.safeParse(value).data ?? null;
}

/** A batch's answer from an untrusted response body, or `null` when it is not one of the API's shapes. */
export function parseRecheckBatchAnswer(value: unknown): RecheckBatchAnswer | null {
  return recheckBatchAnswerSchema.safeParse(value).data ?? null;
}

export type RecheckIdle = { state: 'idle' } & RecheckCount;
export type RecheckRunning = { state: 'running'; processed: number; total: number } & RecheckBatchInput;
/** What the control shows; `null` until the count is known, and after a failed request. */
export type RecheckState = RecheckIdle | RecheckRunning | null;

export function startRun({ count }: RecheckCount): RecheckRunning {
  return { state: 'running', processed: 0, total: count, after: null, version: null };
}

/** One request's outcome as a Server Action reports it. */
export type RecheckBatchResult = { ok: true; answer: RecheckBatchAnswer } | { ok: false; message: string };

/**
 * The state after a batch, and what to do next: `ask` for another one, or stop. A failed request stops
 * the run, so an error can never loop. `paused` is an end that is not worth a "finished": the scoring
 * limit was reached, which the button's reason says.
 */
export function afterBatch(
  run: RecheckRunning,
  result: RecheckBatchResult,
):
  | { next: 'ask'; state: RecheckRunning }
  | { next: 'finished' | 'paused'; state: RecheckIdle }
  | { next: 'failed'; state: null; error: string } {
  if (!result.ok) return { next: 'failed', state: null, error: result.message };
  const { answer } = result;
  if (answer.done) {
    const { count, paused } = answer;
    return { next: paused ? 'paused' : 'finished', state: { state: 'idle', count, paused } };
  }
  const processed = run.processed + answer.processed;
  const { after, version } = answer;
  // From what is left, not from the first count: it changes with an edit, a pause or a new Application.
  return { next: 'ask', state: { state: 'running', processed, total: processed + answer.left, after, version } };
}

const IDLE_HELP = 'Brings candidates not yet checked against the saved requirements up to date.';

/** The button's name, whether it can be pressed, and the lines of its tooltip. */
export function recheckButton(state: RecheckState): {
  label: string;
  disabled: boolean;
  running: boolean;
  help: string;
  /** Why it is disabled, when the person can't tell. */
  reason?: string;
} {
  if (state === null) return { label: 'Re-check', disabled: true, running: false, help: IDLE_HELP };
  if (state.state === 'running') {
    return {
      label: `Re-checking… ${state.processed} / ${state.total}`,
      disabled: true,
      running: true,
      help: 'Checking candidates against the saved requirements. Keep this page open until it finishes.',
    };
  }
  if (state.count > 0) {
    return { label: `Re-check ${state.count}`, disabled: false, running: false, help: IDLE_HELP };
  }
  const reason = state.paused
    ? 'Scoring limit reached for today. Try again tomorrow.'
    : 'No candidates are waiting to be checked.';
  // While paused, "0" would say that nobody is waiting, but some may be waiting for a score.
  return { label: state.paused ? 'Re-check' : 'Re-check 0', disabled: true, running: false, help: IDLE_HELP, reason };
}
