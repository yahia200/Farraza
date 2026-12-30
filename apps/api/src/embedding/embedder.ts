/*
 * The one seam through which Layer 3 (embedding match) reaches an embedding
 * model. Shaped by what the caller needs, not by any provider's request: each
 * provider is a class of its own (ADR-0008:
 * docs/adr/0008-embeddings-behind-an-embedder-interface-and-stored-as-real-arrays.md),
 * Ollama in development and Cloudflare Workers AI in production (ADR-0010).
 */

/**
 * What the text is for. A `query` is a Requirement's sentence, a `document` is a
 * chunk of CV text. Some models want the two embedded differently.
 */
export type EmbedKind = 'query' | 'document';

export interface EmbedResult {
  /** One vector per non-blank input text, in the same order (blank texts have no vector). */
  vectors: number[][];
  /** The model that produced the vectors, stored beside them. */
  model: string;
  /** Length of every vector, stored beside them. */
  dimensions: number;
}

export interface EmbedOptions {
  /**
   * Gives up when it fires, with an `EmbedderError`. One signal can cover several
   * calls, for example `AbortSignal.timeout(5000)` for the whole of one scoring.
   */
  signal?: AbortSignal | undefined;
}

export interface Embedder {
  /**
   * The configured model: what every `embed` result carries as `model`. Lets a caller tell
   * whether vectors it has stored are still this model's without embedding anything.
   */
  readonly model: string;

  /**
   * Until when the service refuses every call because a daily limit is used up, or
   * null when it can be called. While it is set, `embed` throws without calling the
   * service. It is only known after a refused call, so null is no promise that the
   * next call works. Always null for Ollama, which has no limit.
   */
  readonly pausedUntil: Date | null;

  /**
   * Embeds the texts. Blank texts (empty or whitespace only) are skipped: they
   * are never sent to the model and get no vector, so the result has exactly
   * one vector per non-blank input, in input order. Callers that need one
   * vector per text must pass non-blank texts only. An implementation that
   * cannot return a vector for every non-blank text throws instead of
   * returning fewer. With no non-blank text the result has no vectors.
   * Throws an `EmbedderError` when the service is unreachable, answers badly, is
   * paused or takes too long, and when `options.signal` fires.
   */
  embed(texts: string[], kind: EmbedKind, options?: EmbedOptions): Promise<EmbedResult>;
}

/**
 * Injection token for the configured `Embedder`, or `null` when Layer 3 is off
 * (`EMBEDDING_PROVIDER` unset). Inject it with
 * `@Inject(EMBEDDER) embedder: Embedder | null`.
 */
export const EMBEDDER = Symbol('EMBEDDER');

/**
 * Any failure reaching or reading the embedding service. The message is for logs,
 * so the class of a hosted service keeps secrets and embedded texts out of it.
 */
export class EmbedderError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'EmbedderError';
  }
}
