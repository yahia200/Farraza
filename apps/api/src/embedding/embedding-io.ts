import { REQUIREMENT_QUERY_INSTRUCTION } from '@repo/shared';
import { EmbedderError, type EmbedKind } from './embedder.js';

/*
 * What every Embedder does with its texts and with the vectors that come back,
 * whatever the provider's request looks like.
 */

/**
 * The texts to send: without the blank ones, and with REQUIREMENT_QUERY_INSTRUCTION in
 * front of Requirement sentences (kind `query`) only. The scoring was tested with that exact
 * prefix (`embedding-match.ts` in @repo/shared), so it goes on the text itself and never into a
 * provider's own field.
 */
export function toInput(texts: string[], kind: EmbedKind): string[] {
  return texts
    .filter((text) => text.trim() !== '')
    .map((text) => (kind === 'query' ? `${REQUIREMENT_QUERY_INSTRUCTION}${text}` : text));
}

/** Checks that `vectors` is one non-empty vector of numbers per input, all of one length. */
export function checkVectors(vectors: unknown, inputCount: number, service: string): number[][] {
  if (!Array.isArray(vectors)) {
    throw new EmbedderError(`${service} answered with no embeddings array`);
  }
  if (vectors.length !== inputCount) {
    throw new EmbedderError(`${service} returned ${vectors.length} vectors for ${inputCount} inputs`);
  }
  if (!vectors.every(isNumberArray)) {
    throw new EmbedderError(`${service} returned an element that is not an array of numbers`);
  }
  const dimensions = vectors[0]?.length;
  if (dimensions === 0) {
    throw new EmbedderError(`${service} returned an empty vector`);
  }
  if (vectors.some((vector) => vector.length !== dimensions)) {
    throw new EmbedderError(`${service} returned vectors of different lengths`);
  }
  return vectors;
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((n) => typeof n === 'number');
}
