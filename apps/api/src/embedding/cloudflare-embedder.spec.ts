import { inspect } from 'node:util';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIREMENT_QUERY_INSTRUCTION } from '@repo/shared';
import { CloudflareEmbedder, type CloudflareEmbedderOptions } from './cloudflare-embedder.js';
import { EmbedderError } from './embedder.js';

// The answers below have the shapes of Cloudflare's pages, read on 2026-12-30: the envelope on
// https://developers.cloudflare.com/workers-ai/get-started/rest-api/, `result` in the model's
// schema-output.json, the codes on https://developers.cloudflare.com/workers-ai/platform/errors/.

const MODEL = '@cf/qwen/qwen3-embedding-0.6b';
const TOKEN = 'test-token-that-must-stay-secret';

interface Call {
  url: string;
  init: RequestInit;
  texts: string[];
}

/** A `fetch` that records each call and answers with `respond` (`index` counts from 0). */
function fakeFetch(respond: (call: Call, index: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = async (input: string | URL | Request, init: RequestInit = {}) => {
    const { text } = JSON.parse(init.body as string) as { text: string[] };
    const call = { url: input instanceof Request ? input.url : String(input), init, texts: text };
    calls.push(call);
    // Like the real one, it refuses a signal that has already fired.
    init.signal?.throwIfAborted();
    return respond(call, calls.length - 1);
  };
  return { calls, fetch: fetchImpl as typeof fetch };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const success = (data: unknown) =>
  json({ result: { data, shape: [1, 2] }, success: true, errors: [], messages: [] });

const refusal = (status: number, code: number | undefined, message: string) =>
  json({ result: null, success: false, errors: [{ code, message }], messages: [] }, status);
// The two messages are the ones on the errors page.
const OUT_OF_CAPACITY = 'Capacity temporarily exceeded, please try again.';
const DAILY_LIMIT =
  "You have used up your daily free allocation of 10,000 neurons. Please upgrade to Cloudflare's Workers Paid plan if you would like to continue usage.";

/** Never answers: rejects with the signal's reason when that fires, as `fetch` does. */
const hang = (call: Call) =>
  new Promise<Response>((_resolve, reject) => {
    const signal = call.init.signal;
    signal?.addEventListener('abort', () => reject(signal.reason as Error));
  });

/** The error `embed` ends with. Fails the test when it isn't an `EmbedderError`. */
async function failureOf(embedding: Promise<unknown>): Promise<EmbedderError> {
  const error = await embedding.then(
    () => new Error('embed() did not fail'),
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(EmbedderError);
  return error as EmbedderError;
}

/** One unit vector per text, whose direction is the number the text ends with. */
const direction = (text: string) => {
  const angle = Number(/\d+$/.exec(text)?.[0] ?? 0) / 100;
  return [Math.cos(angle), Math.sin(angle)];
};
const answer = (call: Call) => success(call.texts.map(direction));

const make = (fetchImpl: typeof fetch, options: Partial<CloudflareEmbedderOptions> = {}) =>
  new CloudflareEmbedder({
    accountId: 'test-account',
    apiToken: TOKEN,
    model: MODEL,
    fetch: fetchImpl,
    retryDelayMs: 1,
    ...options,
  });

describe('CloudflareEmbedder', () => {
  /** Every line the embedder logs. */
  let logged: string[];

  beforeEach(() => {
    logged = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation((...parts: unknown[]) => {
        logged.push(parts.map(String).join(' '));
      });
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('posts the texts to the model of the account, with the token', async () => {
    const { calls, fetch } = fakeFetch(answer);

    const result = await make(fetch).embed(['text 0'], 'document');

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/test-account/ai/run/@cf/qwen/qwen3-embedding-0.6b',
    );
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.init.headers).toEqual({
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'application/json',
    });
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ text: ['text 0'] });
    expect(result).toEqual({ vectors: [[1, 0]], model: MODEL, dimensions: 2 });
  });

  it('puts the query instruction in front of a query, and nothing in front of a document', async () => {
    const { calls, fetch } = fakeFetch(answer);
    const embedder = make(fetch);

    await embedder.embed(['Leads a team'], 'query');
    await embedder.embed(['Led a team'], 'document');

    expect(calls[0]!.texts).toEqual([`${REQUIREMENT_QUERY_INSTRUCTION}Leads a team`]);
    expect(calls[1]!.texts).toEqual(['Led a team']);
  });

  it('sends 33 texts as two calls at once, and returns the vectors in the order of the texts', async () => {
    const texts = Array.from({ length: 33 }, (_, i) => `text ${i}`);
    let answerFirst = () => {};
    // The first call is only answered once the second one has been.
    const { calls, fetch } = fakeFetch(async (call, index) => {
      if (index === 0) await new Promise<void>((resolve) => (answerFirst = resolve));
      else setTimeout(answerFirst, 0);
      return answer(call);
    });

    const result = await make(fetch).embed(texts, 'document');

    expect(calls.map((call) => call.texts.length)).toEqual([32, 1]);
    expect(result.vectors).toHaveLength(33);
    result.vectors.forEach((vector, i) => {
      expect(vector[0]).toBeCloseTo(Math.cos(i / 100), 10);
      expect(vector[1]).toBeCloseTo(Math.sin(i / 100), 10);
    });
  });

  it('sends 32 texts as one call', async () => {
    const { calls, fetch } = fakeFetch(answer);

    await make(fetch).embed(Array.from({ length: 32 }, (_, i) => `text ${i}`), 'document');

    expect(calls).toHaveLength(1);
  });

  it('skips blank texts, and makes no call when nothing is left', async () => {
    const { calls, fetch } = fakeFetch(answer);
    const embedder = make(fetch);

    const some = await embedder.embed(['text 1', '', '  \n', 'text 2'], 'document');
    const none = await embedder.embed(['', ' '], 'query');

    expect(calls.map((call) => call.texts)).toEqual([['text 1', 'text 2']]);
    expect(some.vectors).toHaveLength(2);
    expect(none).toEqual({ vectors: [], model: MODEL, dimensions: 0 });
  });

  it('scales every vector to length 1', async () => {
    const { fetch } = fakeFetch(() => success([[3, 4], [0, -2]]));

    const { vectors } = await make(fetch).embed(['a', 'b'], 'document');

    expect(vectors[0]![0]).toBeCloseTo(0.6, 10);
    expect(vectors[0]![1]).toBeCloseTo(0.8, 10);
    expect(vectors[1]).toEqual([0, -1]);
  });

  describe('out of capacity (3040)', () => {
    it('tries once more, and succeeds', async () => {
      const { calls, fetch } = fakeFetch((call, index) =>
        index === 0 ? refusal(429, 3040, OUT_OF_CAPACITY) : answer(call),
      );

      const result = await make(fetch).embed(['text 0'], 'document');

      expect(calls.map((call) => call.texts)).toEqual([['text 0'], ['text 0']]);
      expect(result.vectors).toEqual([[1, 0]]);
    });

    it('gives up after the second refusal, and does not pause', async () => {
      const { calls, fetch } = fakeFetch(() => refusal(429, 3040, OUT_OF_CAPACITY));
      const embedder = make(fetch);

      const error = await failureOf(embedder.embed(['text 0'], 'document'));

      expect(calls).toHaveLength(2);
      expect(error.message).toMatch(/HTTP 429.*3040.*Capacity temporarily exceeded/);
      expect(embedder.pausedUntil).toBeNull();
    });

    it('does not try again when the time runs out first', async () => {
      const { calls, fetch } = fakeFetch(() => refusal(429, 3040, OUT_OF_CAPACITY));
      const embedder = make(fetch, { retryDelayMs: 60_000 });

      const error = await failureOf(
        embedder.embed(['text 0'], 'document', { signal: AbortSignal.timeout(20) }),
      );

      expect(calls).toHaveLength(1);
      expect(error.message).toMatch(/3040/);
    });
  });

  describe('daily limit (3036)', () => {
    /** An embedder whose clock the test moves. */
    const at = (time: string, respond: Parameters<typeof fakeFetch>[0]) => {
      const clock = { time: Date.parse(time) };
      const { calls, fetch } = fakeFetch(respond);
      return { clock, calls, embedder: make(fetch, { now: () => clock.time }) };
    };

    it('pauses until the next 00:00 UTC, without a second try', async () => {
      const { calls, embedder } = at('2026-12-31T15:30:00Z', () => refusal(429, 3036, DAILY_LIMIT));
      expect(embedder.pausedUntil).toBeNull();

      const error = await failureOf(embedder.embed(['text 0'], 'document'));

      expect(calls).toHaveLength(1);
      expect(error.message).toMatch(/3036.*daily free allocation.*2027-01-01T00:00:00\.000Z/);
      expect(embedder.pausedUntil).toEqual(new Date('2027-01-01T00:00:00Z'));
    });

    it('sends nothing while paused, and calls again after midnight', async () => {
      const { clock, calls, embedder } = at('2026-12-30T15:30:00Z', (call, index) =>
        index === 0 ? refusal(429, 3036, DAILY_LIMIT) : answer(call),
      );
      await failureOf(embedder.embed(['text 0'], 'document'));

      clock.time = Date.parse('2026-12-30T23:59:59.999Z');
      const error = await failureOf(embedder.embed(['text 0'], 'document'));
      expect(error.message).toMatch(/daily.*2026-12-31T00:00:00\.000Z/);
      expect(calls).toHaveLength(1);

      clock.time = Date.parse('2026-12-31T00:00:00Z');
      expect(embedder.pausedUntil).toBeNull();
      expect((await embedder.embed(['text 0'], 'document')).vectors).toEqual([[1, 0]]);
      expect(calls).toHaveLength(2);
    });

    it('does not lose the new day when a call sent before midnight is refused after it', async () => {
      const { clock, embedder } = at('2026-12-30T23:59:59.900Z', () => {
        clock.time = Date.parse('2026-12-31T00:00:00.200Z');
        return refusal(429, 3036, DAILY_LIMIT);
      });

      await failureOf(embedder.embed(['text 0'], 'document'));

      expect(embedder.pausedUntil).toBeNull();
    });

    it('is recognised by its message when the code is missing or another one', async () => {
      for (const code of [undefined, 9999]) {
        const { embedder } = at('2026-12-30T15:30:00Z', () => refusal(429, code, DAILY_LIMIT));

        await failureOf(embedder.embed(['text 0'], 'document'));

        expect(embedder.pausedUntil).toEqual(new Date('2026-12-31T00:00:00Z'));
      }
    });

    it('also stops the second try of a call that ran beside the refused one', async () => {
      const texts = Array.from({ length: 33 }, (_, i) => `text ${i}`);
      const { calls, embedder } = at('2026-12-30T15:30:00Z', (_call, index) =>
        index === 0 ? refusal(429, 3040, OUT_OF_CAPACITY) : refusal(429, 3036, DAILY_LIMIT),
      );

      await failureOf(embedder.embed(texts, 'document'));
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(calls).toHaveLength(2);
    });
  });

  describe('any other failure', () => {
    it.each([
      ['a refused token', () => refusal(401, 10000, 'Authentication error'), /HTTP 401.*10000.*Authentication error/],
      ['a rate limit', () => refusal(429, 9999, 'Too many requests'), /HTTP 429.*9999.*Too many requests/],
      ['success: false in a 200', () => refusal(200, 5004, 'Invalid data'), /HTTP 200.*5004.*Invalid data/],
      ['an error with no errors list', () => json(null, 500), /HTTP 500/],
      ['an HTML error page', () => new Response('<html>Bad gateway</html>', { status: 502 }), /HTTP 502.*not valid JSON/],
      ['a 200 that is not JSON', () => new Response('<html>', { status: 200 }), /not valid JSON/],
      ['no result', () => json({ result: null, success: true, errors: [] }), /no embeddings array/],
      ['too few vectors', () => success([[1, 0]]), /returned 1 vectors for 2 inputs/],
      ['a vector with a non-number', () => success([[1, 0], [1, 'x']]), /not an array of numbers/],
      ['empty vectors', () => success([[], []]), /empty vector/],
      ['vectors of different lengths', () => success([[1, 0], [1, 0, 0]]), /different lengths/],
      ['a vector of zeros, which has no direction', () => success([[1, 0], [0, 0]]), /cannot be scaled/],
    ])('%s is an EmbedderError, with no second try and no pause', async (_name, respond, message) => {
      const { calls, fetch } = fakeFetch(respond);
      const embedder = make(fetch);

      const error = await failureOf(embedder.embed(['Node', 'Postgres'], 'document'));

      expect(error.message).toMatch(message);
      expect(calls).toHaveLength(1);
      expect(embedder.pausedUntil).toBeNull();
    });

    it('notices a call with one vector too few beside one with one too many', async () => {
      const { fetch } = fakeFetch((_call, index) =>
        success(Array.from({ length: index === 0 ? 31 : 2 }, () => [1, 0])),
      );

      const error = await failureOf(
        make(fetch).embed(Array.from({ length: 33 }, (_, i) => `text ${i}`), 'document'),
      );

      expect(error.message).toMatch(/vectors for (32|1) inputs/);
    });

    it('notices two calls whose vectors differ in length', async () => {
      const { fetch } = fakeFetch((call, index) => success(call.texts.map(() => (index === 0 ? [1, 0] : [1, 0, 0]))));

      const error = await failureOf(
        make(fetch).embed(Array.from({ length: 33 }, (_, i) => `text ${i}`), 'document'),
      );

      expect(error.message).toMatch(/different lengths/);
    });

    it('says why the service could not be reached', async () => {
      const { fetch } = fakeFetch(() => {
        throw new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ECONNREFUSED' }) });
      });

      const error = await failureOf(make(fetch).embed(['text 0'], 'document'));

      expect(error.message).toMatch(/Could not reach Workers AI.*fetch failed.*ECONNREFUSED/);
    });
  });

  describe('time', () => {
    it('gives up on a call that is never answered', async () => {
      const { fetch } = fakeFetch(hang);

      const error = await failureOf(make(fetch, { timeoutMs: 20 }).embed(['text 0'], 'document'));

      expect(error.message).toMatch(/Gave up waiting for Workers AI \(1 text, \d+ ms\)/);
    });

    it("gives up when the caller's signal fires", async () => {
      const { fetch } = fakeFetch(hang);
      const controller = new AbortController();

      const embedding = failureOf(make(fetch).embed(['text 0'], 'document', { signal: controller.signal }));
      controller.abort();

      expect((await embedding).message).toMatch(/Gave up waiting/);
    });

    it('makes no call when the signal fired before', async () => {
      const { calls, fetch } = fakeFetch(answer);

      await failureOf(make(fetch).embed(['text 0'], 'document', { signal: AbortSignal.abort() }));

      expect(calls).toHaveLength(0);
    });
  });

  describe('logs and errors', () => {
    const CV = 'Jane Example, 12 Sample Street, born 1 January 1990';
    /** Everything a log could show of an error: its message, stack and causes. */
    const shown = (error: Error) => inspect(error, { depth: null });

    it('logs the status, the number of texts and the duration of an answered call', async () => {
      const { fetch } = fakeFetch(answer);

      await make(fetch).embed([CV], 'document');

      expect(logged).toEqual([expect.stringMatching(/^Workers AI answered HTTP 200 \(1 text, \d+ ms\)$/)]);
    });

    it.each([
      ['a message that repeats the text', () => refusal(400, 5004, `Invalid data: "${CV}"`)],
      ['a message that repeats a part of the text', () => refusal(400, 5004, 'Invalid data near 12 sample street')],
      ['a message that repeats the token', () => refusal(401, 10000, `Bad header Bearer ${TOKEN}`)],
      ['a refusal that is tried again', () => refusal(429, 3040, `Busy with ${CV} for ${TOKEN}`)],
      ['a daily limit', () => refusal(429, 3036, `No neurons left for ${CV} for ${TOKEN}`)],
      ['a body that is not JSON', () => new Response(`${CV} ${TOKEN}`, { status: 200 })],
      [
        'a failed request',
        () => {
          throw new TypeError(`"Bearer ${TOKEN}" is an invalid header value`, { cause: new Error(CV) });
        },
      ],
    ])('never show the token or a text: %s', async (_name, respond) => {
      const { fetch } = fakeFetch(respond);

      const error = await failureOf(make(fetch).embed([CV], 'document'));

      const everything = [...logged, shown(error)].join('\n');
      expect(everything).not.toContain(TOKEN);
      expect(everything).not.toMatch(/Jane Example|Sample Street|1990/i);
      expect(error.message).toMatch(/Workers AI/);
    });

    it('keep the code when the message is left out', async () => {
      const { fetch } = fakeFetch(() => refusal(400, 5004, `Invalid data: "${CV}"`));

      const error = await failureOf(make(fetch).embed([CV], 'document'));

      expect(error.message).toMatch(/HTTP 400, code 5004: \[message left out/);
    });
  });
});
