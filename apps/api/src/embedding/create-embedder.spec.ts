import { describe, expect, it } from 'vitest';
import { CloudflareEmbedder } from './cloudflare-embedder.js';
import { createEmbedder } from './create-embedder.js';
import { OllamaEmbedder } from './ollama-embedder.js';

describe('createEmbedder', () => {
  it('reports Layer 3 as off (null) without a provider', () => {
    expect(createEmbedder({})).toBeNull();
    expect(createEmbedder({ EMBEDDING_PROVIDER: undefined })).toBeNull();
  });

  it('builds the Ollama embedder', () => {
    const embedder = createEmbedder({
      EMBEDDING_PROVIDER: 'ollama',
      EMBEDDING_BASE_URL: 'http://localhost:11434',
      EMBEDDING_MODEL: 'qwen3-embedding:0.6b',
    });

    expect(embedder).toBeInstanceOf(OllamaEmbedder);
    expect(embedder).toMatchObject({ model: 'qwen3-embedding:0.6b', pausedUntil: null });
  });

  it('builds the Cloudflare embedder', () => {
    const embedder = createEmbedder({
      EMBEDDING_PROVIDER: 'cloudflare',
      EMBEDDING_MODEL: '@cf/qwen/qwen3-embedding-0.6b',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    });

    expect(embedder).toBeInstanceOf(CloudflareEmbedder);
    expect(embedder).toMatchObject({ model: '@cf/qwen/qwen3-embedding-0.6b', pausedUntil: null });
  });

  it('throws on an incomplete set instead of turning Layer 3 off', () => {
    expect(() => createEmbedder({ EMBEDDING_PROVIDER: 'ollama', EMBEDDING_MODEL: 'm' })).toThrow(
      /EMBEDDING_BASE_URL/,
    );
    expect(() =>
      createEmbedder({ EMBEDDING_PROVIDER: 'cloudflare', EMBEDDING_MODEL: 'm', CLOUDFLARE_ACCOUNT_ID: 'a' }),
    ).toThrow(/CLOUDFLARE_API_TOKEN/);
  });
});
