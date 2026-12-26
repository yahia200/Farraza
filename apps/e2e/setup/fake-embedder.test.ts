import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startFakeEmbedder } from './fake-embedder.ts';

let server: Server;
let url: string;
beforeAll(async () => {
  server = await startFakeEmbedder(0);
  url = `http://localhost:${(server.address() as AddressInfo).port}/api/embed`;
});
afterAll(() => server.close());

async function embed(...input: string[]): Promise<number[][]> {
  const response = await fetch(url, { method: 'POST', body: JSON.stringify({ model: 'any', input, truncate: false }) });
  expect(response.status).toBe(200);
  return ((await response.json()) as { embeddings: number[][] }).embeddings;
}
const similarity = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i]!, 0);

describe('the fake embedder', () => {
  it('gives the same text the same vector, whatever is sent with it', async () => {
    const [alone] = await embed('Five years of TypeScript');
    const [, second] = await embed('Forklift licence', 'Five years of TypeScript');
    expect(second).toEqual(alone);
  });

  it('gives every text a vector of one length and size 1, as Ollama does', async () => {
    const vectors = await embed('a', 'A much longer text about TypeScript, Postgres and testing.', '?!');
    expect(new Set(vectors.map((vector) => vector.length)).size).toBe(1);
    for (const vector of vectors) expect(similarity(vector, vector)).toBeCloseTo(1);
  });

  it('puts texts that share words closer together', async () => {
    const [requirement, close, far] = await embed('TypeScript and Postgres', 'I used Postgres with TypeScript', 'Forklift licence');
    expect(similarity(requirement!, close!)).toBeGreaterThan(similarity(requirement!, far!));
  });
});
