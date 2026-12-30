import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EMBEDDER, type Embedder } from './embedder.js';
import { createEmbedder, EMBEDDING_VARIABLES } from './create-embedder.js';

// Global like StorageModule and PrismaModule, so the scoring code can inject
// EMBEDDER without importing this module. The value is null when Layer 3 is off.
// Docs: custom providers / useFactory, node_modules/@nestjs/common/interfaces/modules/provider.interface.d.ts
@Global()
@Module({
  providers: [
    {
      provide: EMBEDDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Embedder | null =>
        createEmbedder(
          Object.fromEntries(EMBEDDING_VARIABLES.map((name) => [name, config.get<string>(name)])),
        ),
    },
  ],
  exports: [EMBEDDER],
})
export class EmbeddingModule {}
