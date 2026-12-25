import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  AuthorizationError,
  AuthorizationModule,
  AuthorizationService,
} from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MemberRole, Membership } from '../companies/company.js';
import type { FormsRepository } from '../forms/forms.repository.js';
import type { JobWithStages } from '../jobs/job.js';
import type { JobsService } from '../jobs/jobs.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { User } from '../users/user.js';
import { ApplicationPolicy } from './application.policy.js';
import type { PipelineRepository } from './pipeline.repository.js';
import { STATUS_FOR_STAGE } from './pipeline.js';
import { PipelineService } from './pipeline.service.js';

// Moving an Application to another Stage (`PipelineService.move`), through the service, with the real
// ApplicationPolicy (as in pipeline.rating.spec.ts). The fake repository mirrors the conditional write
// of `PipelineRepository.move`: nothing changes when the Application is no longer in `from`. The SQL
// itself is pinned in pipeline.repository.spec.ts.

type PublicApi<T> = { [K in keyof T]: T[K] };

class InMemoryPipelineRepository implements Pick<
  PublicApi<PipelineRepository>,
  'findStageOf' | 'move'
> {
  readonly application = {
    id: 'app-1',
    companyId: 'company-1',
    jobId: 'job-1',
    stageId: 'stage-applied',
    status: 'active',
  };
  /** When set, a colleague's Move to this Stage lands between the service's read and its write. */
  colleagueMovesTo: string | null = null;

  async findStageOf(
    companyId: string,
    jobId: string,
    applicationId: string,
  ): Promise<string | null> {
    const { application } = this;
    const found =
      application.id === applicationId &&
      application.companyId === companyId &&
      application.jobId === jobId;
    const stageId = found ? application.stageId : null;
    if (this.colleagueMovesTo) application.stageId = this.colleagueMovesTo;
    return stageId;
  }

  async move(input: Parameters<PipelineRepository['move']>[0]) {
    if (this.application.stageId !== input.from.id) return null;
    const status = STATUS_FOR_STAGE[input.to.kind];
    Object.assign(this.application, { stageId: input.to.id, status });
    return { status };
  }
}

/** Mirrors JobsService.get: company-1 has the Job `engineer`; anything else is 404. */
class FakeJobs implements Pick<PublicApi<JobsService>, 'get'> {
  async get(membership: Membership, jobSlug: string): Promise<JobWithStages> {
    if (membership.company.id !== 'company-1' || jobSlug !== 'engineer')
      throw new NotFoundException();
    return {
      id: 'job-1',
      title: jobSlug,
      slug: jobSlug,
      description: null,
      status: 'open',
      openedAt: null,
      closedAt: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      highlightedQuestionKeys: [],
      ratingCriteria: [],
      screeningRules: [],
      stages: [
        {
          id: 'stage-applied',
          name: 'Applied',
          position: 0,
          kind: 'normal',
          publicLabel: 'received',
        },
        {
          id: 'stage-interview',
          name: 'Interview',
          position: 1,
          kind: 'normal',
          publicLabel: 'in_review',
        },
        {
          id: 'stage-rejected',
          name: 'Rejected',
          position: 2,
          kind: 'rejected',
          publicLabel: 'closed',
        },
      ],
    };
  }
}

const JUST_MOVED = 'Someone else just moved this candidate';
const ALREADY_THERE = 'already in that stage';

describe('PipelineService.move', () => {
  let repository: InMemoryPipelineRepository;
  let service: PipelineService;

  beforeEach(async () => {
    repository = new InMemoryPipelineRepository();
    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [ApplicationPolicy],
    }).compile();
    service = new PipelineService(
      repository as unknown as PipelineRepository,
      new FakeJobs() as unknown as JobsService,
      moduleRef.get(AuthorizationService),
      {} as StorageService,
      {} as FormsRepository,
    );
  });

  function move(
    body: Parameters<PipelineService['move']>[4],
    role: MemberRole = 'recruiter',
  ) {
    const membership: Membership = {
      userId: `user-${role}`,
      role,
      company: {
        id: 'company-1',
        name: 'Acme',
        slug: 'acme',
        logoUrl: null,
        logoSource: null,
        brandColor: null,
      },
    };
    const user: User = {
      id: membership.userId,
      email: `${membership.userId}@acme.test`,
      emailVerified: true,
      name: membership.userId,
    };
    return service.move(user, membership, 'engineer', 'app-1', body);
  }

  async function refusal(attempt: Promise<unknown>): Promise<Error> {
    return attempt.then(
      () => expect.fail('the Move was accepted'),
      (error: Error) => error,
    );
  }

  it('moves the Application when the sender saw its current Stage', async () => {
    await expect(
      move({ stageId: 'stage-interview', fromStageId: 'stage-applied' }),
    ).resolves.toEqual({
      id: 'app-1',
      stageId: 'stage-interview',
      status: 'active',
    });
    expect(repository.application.stageId).toBe('stage-interview');
  });

  it("refuses a Move from an out-of-date Stage, so a colleague's reject stands", async () => {
    await move({ stageId: 'stage-rejected' });

    const error = await refusal(
      move({ stageId: 'stage-interview', fromStageId: 'stage-applied' }),
    );

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toContain(JUST_MOVED);
    expect(repository.application).toMatchObject({
      stageId: 'stage-rejected',
      status: 'rejected',
    });
  });

  it('moves the Application from wherever it is when no fromStageId is sent', async () => {
    await move({ stageId: 'stage-rejected' });

    await expect(move({ stageId: 'stage-interview' })).resolves.toMatchObject({
      stageId: 'stage-interview',
      status: 'active',
    });
  });

  it.each([
    ['its current Stage', 'stage-rejected'],
    ['an out-of-date Stage', 'stage-applied'],
    ['no Stage', undefined],
  ])(
    'says the candidate is already there when the target is the current Stage and the sender saw %s',
    async (_seen, fromStageId) => {
      await move({ stageId: 'stage-rejected' });

      const error = await refusal(
        move({ stageId: 'stage-rejected', fromStageId }),
      );

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.message).toContain(ALREADY_THERE);
    },
  );

  it('still refuses when a colleague moves the candidate between the read and the write', async () => {
    repository.colleagueMovesTo = 'stage-rejected';

    const error = await refusal(
      move({ stageId: 'stage-interview', fromStageId: 'stage-applied' }),
    );

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toContain(JUST_MOVED);
    expect(repository.application.stageId).toBe('stage-rejected');
  });

  it("refuses a target that is not one of the Job's Stages", async () => {
    await expect(
      move({ stageId: 'stage-of-another-job', fromStageId: 'stage-applied' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses an interviewer, whatever Stage they saw', async () => {
    await expect(
      move(
        { stageId: 'stage-interview', fromStageId: 'stage-applied' },
        'interviewer',
      ),
    ).rejects.toBeInstanceOf(AuthorizationError);
    expect(repository.application.stageId).toBe('stage-applied');
  });
});
