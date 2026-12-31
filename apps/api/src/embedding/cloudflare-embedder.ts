import { setTimeout as sleep } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import {
  EmbedderError,
  type Embedder,
  type EmbedKind,
  type EmbedOptions,
  type EmbedResult,
} from './embedder.js';
import { checkVectors, toInput } from './embedding-io.js';

/*
 * Embedder backed by Cloudflare Workers AI (ADR-0010:
 * docs/adr/0010-workers-ai-in-production-and-scoring-inside-requests.md). Docs:
 * - Request and envelope: https://developers.cloudflare.com/workers-ai/get-started/rest-api/
 * - The model's schemas: https://developers.cloudflare.com/workers-ai/models/qwen3-embedding-0.6b/
 *   (schema-input.json: `text`, at most 32 strings; schema-output.json: `data`, `shape`)
 * - Error codes: https://developers.cloudflare.com/workers-ai/platform/errors/
 */

export interface CloudflareEmbedderOptions {
  accountId: string;
  /** Needs the permissions Workers AI Read and Edit. */
  apiToken: string;
  /** Model id, e.g. @cf/qwen/qwen3-embedding-0.6b. */
  model: string;
  /** Injectable for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Upper bound for one `embed`, with all its calls and the second try. */
  timeoutMs?: number;
  /** Wait before the second try after "out of capacity". */
  retryDelayMs?: number;
  /** Injectable for tests; the current time in milliseconds. */
  now?: () => number;
}

/** `maxItems` of `text` in the model's schema-input.json. */
const MAX_TEXTS_PER_CALL = 32;
/** Not measured: no live call has been made yet. A submit passes its own, shorter signal. */
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_DELAY_MS = 500;

/*
 * The two errors that are not simply a failure, by code or by the documented message.
 * The message counts too because Cloudflare's OpenAPI schema for this route promises a
 * `message` on every error but no `code`, and a missed daily limit would mean no pause.
 */
const OUT_OF_CAPACITY = { code: 3040, phrase: /capacity temporarily exceeded/i };
const DAILY_LIMIT = { code: 3036, phrase: /daily free allocation/i };

interface ApiError {
  code?: unknown;
  message?: unknown;
}

/** The only failure worth a second try. */
class OutOfCapacityError extends EmbedderError {}

export class CloudflareEmbedder implements Embedder {
  private readonly model: string;
  private readonly logger = new Logger(CloudflareEmbedder.name);
  private readonly endpoint: string;
  private readonly apiToken: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly now: () => number;
  /** In memory only: after a restart, the first refused call sets it again. */
  private pause: Date | null = null;

  constructor(options: CloudflareEmbedderOptions) {
    this.model = options.model;
    this.endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(options.accountId)}/ai/run/${options.model}`;
    this.apiToken = options.apiToken;
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.now = options.now ?? Date.now;
  }

  get pausedUntil(): Date | null {
    return this.pause && this.pause.getTime() > this.now() ? this.pause : null;
  }

  async embed(texts: string[], kind: EmbedKind, options: EmbedOptions = {}): Promise<EmbedResult> {
    const input = toInput(texts, kind);
    if (input.length === 0) return { vectors: [], model: this.model, dimensions: 0 };

    // Types: node_modules/@types/node/web-globals/abortcontroller.d.ts (`any`, `timeout`).
    const deadline = AbortSignal.timeout(this.timeoutMs);
    const signal = options.signal ? AbortSignal.any([deadline, options.signal]) : deadline;

    const batches: string[][] = [];
    for (let i = 0; i < input.length; i += MAX_TEXTS_PER_CALL) {
      batches.push(input.slice(i, i + MAX_TEXTS_PER_CALL));
    }
    const answers = await Promise.all(batches.map((batch) => this.run(batch, signal)));
    const vectors = checkVectors(answers.flat(), input.length, 'Workers AI').map(toUnitLength);
    return { vectors, model: this.model, dimensions: vectors[0]!.length };
  }

  /** One batch, with a second try when Cloudflare is out of capacity and there is time left. */
  private async run(batch: string[], signal: AbortSignal): Promise<number[][]> {
    try {
      return await this.post(batch, signal);
    } catch (error) {
      if (!(error instanceof OutOfCapacityError)) throw error;
      try {
        // Docs: node_modules/@types/node/timers/promises.d.ts (`setTimeout`, option `signal`).
        await sleep(this.retryDelayMs, undefined, { signal });
      } catch {
        throw error; // No time left: "out of capacity" says more than "gave up waiting".
      }
      this.logger.warn(`${error.message}. Trying once more`);
      return this.post(batch, signal);
    }
  }

  private async post(batch: string[], signal: AbortSignal): Promise<number[][]> {
    const { pausedUntil } = this;
    if (pausedUntil) {
      throw new EmbedderError(
        `The daily free limit of Workers AI is used up. No calls until ${pausedUntil.toISOString()}`,
      );
    }
    if (signal.aborted) throw new EmbedderError('Gave up on Workers AI before calling it: no time left');

    const startedAt = this.now();
    const size = () =>
      `(${batch.length} ${batch.length === 1 ? 'text' : 'texts'}, ${this.now() - startedAt} ms)`;

    let status: number;
    let answer: string;
    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.apiToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: batch }),
        signal,
      });
      status = response.status;
      answer = await response.text();
    } catch (cause) {
      if (signal.aborted) {
        throw new EmbedderError(`Gave up waiting for Workers AI ${size()}`);
      }
      // `cause` is not passed on: `fetch` puts an invalid header, so the token, in its message.
      throw new EmbedderError(`Could not reach Workers AI: ${this.safe(describeCause(cause), batch)} ${size()}`);
    }

    const answered = `Workers AI answered HTTP ${status}`;
    let body: { result?: { data?: unknown } | null; success?: unknown; errors?: unknown } | null;
    try {
      body = JSON.parse(answer) as typeof body;
    } catch {
      // Neither the body nor the SyntaxError, which quotes it, is passed on.
      throw new EmbedderError(`${answered} with a body that is not valid JSON ${size()}`);
    }

    if (status >= 200 && status < 300 && body?.success === true) {
      const vectors = checkVectors(body.result?.data, batch.length, 'Workers AI');
      this.logger.log(`${answered} ${size()}`);
      return vectors;
    }

    const errors = (Array.isArray(body?.errors) ? body.errors : []) as (ApiError | null)[];
    const details = errors.map((error) => {
      const code = typeof error?.code === 'number' ? error.code : 'none';
      return `code ${code}: ${this.safe(String(error?.message), batch)}`;
    });
    const message = `${answered}, ${details.join('; ') || 'no error given'} ${size()}`;
    if (includesError(errors, DAILY_LIMIT)) {
      // From when the call was sent: one that was refused just after midnight used up the
      // day before, and must not cost the new one.
      this.pause = nextUtcMidnight(startedAt);
      const until = this.pausedUntil;
      throw new EmbedderError(until ? `${message}. No calls until ${until.toISOString()}` : message);
    }
    throw includesError(errors, OUT_OF_CAPACITY) ? new OutOfCapacityError(message) : new EmbedderError(message);
  }

  /** A message from outside, or a note in its place when it repeats the token or a part of a text. */
  private safe(message: string, batch: string[]): string {
    const repeats = [this.apiToken, ...batch].some((secret) => sharesText(message, secret));
    return repeats ? '[message left out: it repeats what was sent]' : message.slice(0, 300);
  }
}

/** True when `message` holds `secret`, or any run of 12 characters of it. Ignores case and spacing. */
function sharesText(message: string, secret: string): boolean {
  const RUN = 12;
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
  const haystack = plain(message);
  const needle = plain(secret);
  if (needle.length <= RUN) return haystack.includes(needle);
  for (let i = 0; i + RUN <= haystack.length; i++) {
    if (needle.includes(haystack.slice(i, i + RUN))) return true;
  }
  return false;
}

/** `fetch` only says "fetch failed"; the reason, such as ECONNREFUSED, is the code of its cause. */
function describeCause(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const code = (error.cause as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? `${error.message} (${code})` : error.message;
}

function includesError(errors: (ApiError | null)[], known: { code: number; phrase: RegExp }): boolean {
  return errors.some((error) => error?.code === known.code || known.phrase.test(String(error?.message)));
}

/** Cloudflare's daily limits reset at 00:00 UTC (https://developers.cloudflare.com/workers-ai/platform/pricing/). */
function nextUtcMidnight(time: number): Date {
  const date = new Date(time);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
}

/** The scorer's dot product needs length 1, and Cloudflare does not say whether its vectors have it. */
function toUnitLength(vector: number[]): number[] {
  const length = Math.hypot(...vector);
  if (!(length > 0 && Number.isFinite(length))) {
    throw new EmbedderError('Workers AI returned a vector that cannot be scaled to length 1');
  }
  return vector.map((value) => value / length);
}
