/**
 * Stands in for Ollama's `POST /api/embed` (https://docs.ollama.com/api/embed): the API needs an
 * embedder, because match scoring is always on. Each word counts in one of the vector's places, so
 * a vector depends only on its text, and texts that share words score higher.
 *
 * `PUT /failing/<word>` makes it refuse every call that holds that word, until `DELETE /failing/<word>`.
 * All other calls go on working, so tests that run at the same time don't notice. Tests use
 * support/embedder.ts.
 */
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { json } from 'node:stream/consumers';

const DIMENSIONS = 256;

function vectorOf(text: string): number[] {
  const vector = Array.from({ length: DIMENSIONS }, () => 0);
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? ['']) {
    vector[createHash('sha256').update(word).digest().readUInt32BE() % DIMENSIONS]! += 1;
  }
  const size = Math.hypot(...vector);
  return vector.map((value) => value / size);
}

export async function startFakeEmbedder(port: number): Promise<Server> {
  const failing = new Set<string>();
  const server = createServer(async (request, response) => {
    const [, word] = /^\/failing\/([\w-]+)$/.exec(request.url!) ?? [];
    if (word) {
      if (request.method === 'PUT') failing.add(word);
      else failing.delete(word);
      return response.end();
    }
    if (request.url !== '/api/embed') return response.end('The fake embedder is running.');
    const { model, input } = (await json(request)) as { model: string; input: string[] };
    if ([...failing].some((word) => input.some((text) => text.includes(word)))) {
      response.statusCode = 503;
      return response.end('The fake embedder refuses this text, as a test asked.');
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ model, embeddings: input.map(vectorOf) }));
  });
  server.listen(port);
  await once(server, 'listening');
  return server;
}
