import { Module } from '@nestjs/common';
import { CompaniesModule } from '../companies/companies.module.js';
import { EmbeddingMatchModule } from '../embedding-match/embedding-match.module.js';
import { JobPolicy } from '../jobs/job.policy.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { RecheckController } from './recheck.controller.js';
import { RecheckRepository } from './recheck.repository.js';
import { RecheckService } from './recheck.service.js';

@Module({
  imports: [
    CompaniesModule,
    JobsModule,
    // The Layer 3 step of a run (`EmbeddingMatchService.score`).
    EmbeddingMatchModule,
  ],
  controllers: [RecheckController],
  providers: [RecheckService, RecheckRepository, JobPolicy],
})
export class RecheckModule {}
