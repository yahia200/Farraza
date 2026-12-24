import { describe, expect, it } from 'vitest';
import type { StageKind } from '../jobs/job.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PipelineRepository } from './pipeline.repository.js';

// As applications.repository.spec.ts: no SQL runs; this records what the repository asks the ORM
// to write. `applications.screening_rejected` is stored, so a move that left it set would keep a
// moved Application listed as New; the service specs' fakes cannot show that.

function recordingPrisma() {
  const updates: unknown[] = [];
  const tx = {
    orm: {
      public: {
        Application: {
          where: () => ({
            updateFirst: async (values: unknown) => {
              updates.push(values);
              return {};
            },
          }),
        },
        ApplicationEvent: { create: async () => ({}) },
      },
    },
  };
  const prisma = {
    db: { transaction: (run: (client: typeof tx) => unknown) => run(tx) },
  };
  return { updates, prisma: prisma as unknown as PrismaService };
}

describe('PipelineRepository.move', () => {
  it.each<StageKind>(['normal', 'hired', 'rejected'])(
    'takes the Application away from where a reject rule put it, moving to a %s Stage',
    async (kind) => {
      const { updates, prisma } = recordingPrisma();

      await new PipelineRepository(prisma).move({
        companyId: 'company-1',
        applicationId: 'application-1',
        actorId: 'user-1',
        from: { id: 'stage-rejected', name: 'Rejected' },
        to: { id: 'stage-2', name: 'Next', kind },
      });

      expect(updates).toMatchObject([
        { stageId: 'stage-2', screeningRejected: false },
      ]);
    },
  );
});
