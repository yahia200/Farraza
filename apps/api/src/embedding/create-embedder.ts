import { CloudflareEmbedder } from './cloudflare-embedder.js';
import type { Embedder } from './embedder.js';
import { OllamaEmbedder } from './ollama-embedder.js';

/** The variables that choose and configure the embedder (docs/environment.md). */
export const EMBEDDING_VARIABLES = [
  'EMBEDDING_PROVIDER',
  'EMBEDDING_MODEL',
  'EMBEDDING_BASE_URL',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_API_TOKEN',
] as const;

export type EmbeddingEnv = Partial<Record<(typeof EMBEDDING_VARIABLES)[number], string | undefined>>;

/**
 * Builds the embedder that `EMBEDDING_PROVIDER` names, or `null` without one:
 * Layer 3 is off, and callers score and show nothing.
 *
 * `env.schema.ts` has already refused an incomplete set at boot. One that gets
 * here all the same throws, so Layer 3 is never off by accident.
 */
export function createEmbedder(env: EmbeddingEnv): Embedder | null {
  const required = (name: keyof EmbeddingEnv): string => {
    const value = env[name];
    if (!value) throw new Error(`${name} is required when EMBEDDING_PROVIDER is "${env.EMBEDDING_PROVIDER}"`);
    return value;
  };

  switch (env.EMBEDDING_PROVIDER) {
    case undefined:
      return null;
    case 'ollama':
      return new OllamaEmbedder({ baseUrl: required('EMBEDDING_BASE_URL'), model: required('EMBEDDING_MODEL') });
    case 'cloudflare':
      return new CloudflareEmbedder({
        accountId: required('CLOUDFLARE_ACCOUNT_ID'),
        apiToken: required('CLOUDFLARE_API_TOKEN'),
        model: required('EMBEDDING_MODEL'),
      });
    default:
      throw new Error(`EMBEDDING_PROVIDER "${env.EMBEDDING_PROVIDER}" is not known`);
  }
}
