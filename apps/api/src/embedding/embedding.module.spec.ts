import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { CloudflareEmbedder } from './cloudflare-embedder.js';
import { EMBEDDER, type Embedder } from './embedder.js';
import { EmbeddingModule } from './embedding.module.js';
import { OllamaEmbedder } from './ollama-embedder.js';

// Boots the module the way the app does (a global ConfigModule feeding it)
// and asks what `EMBEDDER` resolved to.
async function embedderFor(env: Record<string, string>): Promise<Embedder | null> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }),
      EmbeddingModule,
    ],
  }).compile();
  return moduleRef.get<Embedder | null>(EMBEDDER);
}

describe('EmbeddingModule', () => {
  it('boots with the variables unset and provides null: Layer 3 is off', async () => {
    expect(await embedderFor({})).toBeNull();
  });

  it('provides the Ollama embedder', async () => {
    const embedder = await embedderFor({
      EMBEDDING_PROVIDER: 'ollama',
      EMBEDDING_BASE_URL: 'http://localhost:11434',
      EMBEDDING_MODEL: 'qwen3-embedding:0.6b',
    });

    expect(embedder).toBeInstanceOf(OllamaEmbedder);
  });

  it('provides the Cloudflare embedder', async () => {
    const embedder = await embedderFor({
      EMBEDDING_PROVIDER: 'cloudflare',
      EMBEDDING_MODEL: '@cf/qwen/qwen3-embedding-0.6b',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    });

    expect(embedder).toBeInstanceOf(CloudflareEmbedder);
  });
});
