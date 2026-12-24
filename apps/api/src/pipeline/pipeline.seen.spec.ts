import { NotFoundException } from '@nestjs/common';
import type { AuthorizationService } from '@nestjs/authorization';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  CallerMembership,
  MemberRole,
  Membership,
} from '../companies/company.js';
import type { FormsRepository } from '../forms/forms.repository.js';
import type { JobsService } from '../jobs/jobs.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { PipelineRepository } from './pipeline.repository.js';
import { PipelineService } from './pipeline.service.js';

// Marking an Application as seen by one Member (it then leaves their New applications on the
// company overview). The real PipelineService runs against hand-written in-memory fakes, as in
// pipeline.files.spec.ts. The insert-or-ignore itself is the real query's (pipeline.repository.spec.ts
// covers what is sent).

type PublicApi<T> = { [K in keyof T]: T[K] };

class InMemoryPipelineRepository implements Pick<
  PublicApi<PipelineRepository>,
  'markSeen'
> {
  private readonly jobs = [
    { companyId: 'acme', id: 'job-1', slug: 'engineer' },
    { companyId: 'acme', id: 'job-2', slug: 'designer' },
    { companyId: 'globex', id: 'job-3', slug: 'engineer' },
  ];
  /** `<companyId>:<membershipId>` of the memberships that exist. */
  private readonly members = new Set<string>();
  private readonly applications: {
    id: string;
    companyId: string;
    jobId: string;
  }[] = [];
  private readonly views = new Set<string>();

  seedMember(companyId: string, userId: string): void {
    this.members.add(`${companyId}:membership-${userId}`);
  }

  seedApplication(companyId: string, jobId: string, id: string): void {
    this.applications.push({ id, companyId, jobId });
  }

  /** What the Member has seen: the `application_views` rows of their membership. */
  seenBy(userId: string): string[] {
    return [...this.views]
      .filter((view) => view.startsWith(`membership-${userId}:`))
      .map((view) => view.slice(`membership-${userId}:`.length));
  }

  /** Mirrors the one statement: company, Job slug, Application and membership must all match. */
  async markSeen(
    companyId: string,
    membershipId: string,
    jobSlug: string,
    applicationId: string,
  ): Promise<boolean> {
    const job = this.jobs.find(
      (j) => j.companyId === companyId && j.slug === jobSlug,
    );
    const found = this.applications.some(
      (a) =>
        a.id === applicationId &&
        a.companyId === companyId &&
        a.jobId === job?.id,
    );
    if (!found || !this.members.has(`${companyId}:${membershipId}`))
      return false;
    this.views.add(`${membershipId}:${applicationId}`);
    return true;
  }
}

const member = (
  userId: string,
  role: MemberRole = 'owner',
  companyId = 'acme',
): CallerMembership => ({
  id: `membership-${userId}`,
  userId,
  role,
  applicationsSeenBefore: new Date('2026-01-01T00:00:00Z'),
  company: {
    id: companyId,
    name: companyId,
    slug: companyId,
    logoUrl: null,
    logoSource: null,
    brandColor: null,
  },
});

describe('marking an Application as seen', () => {
  let repository: InMemoryPipelineRepository;
  let service: PipelineService;

  beforeEach(() => {
    repository = new InMemoryPipelineRepository();
    service = new PipelineService(
      repository as unknown as PipelineRepository,
      // The one statement finds the Job itself, so nothing else is loaded.
      {} as JobsService,
      {} as AuthorizationService,
      {} as StorageService,
      {} as FormsRepository,
    );
    repository.seedMember('acme', 'olivia');
    repository.seedMember('acme', 'rita');
    repository.seedApplication('acme', 'job-1', 'ada');
    repository.seedApplication('globex', 'job-3', 'linus');
  });

  it('records it for this Member only', async () => {
    await service.markSeen(member('olivia'), 'engineer', 'ada');

    expect(repository.seenBy('olivia')).toEqual(['ada']);
    expect(repository.seenBy('rita')).toEqual([]);
  });

  it('lets an interviewer mark one too', async () => {
    await service.markSeen(member('rita', 'interviewer'), 'engineer', 'ada');

    expect(repository.seenBy('rita')).toEqual(['ada']);
  });

  it('accepts the same Application again', async () => {
    await service.markSeen(member('olivia'), 'engineer', 'ada');
    await service.markSeen(member('olivia'), 'engineer', 'ada');

    expect(repository.seenBy('olivia')).toEqual(['ada']);
  });

  it.each([
    ['of another company', 'engineer', 'linus'],
    ['of another Job than the one addressed', 'designer', 'ada'],
    ['that does not exist', 'engineer', 'nobody'],
    ['under a Job that does not exist', 'sales', 'ada'],
  ])('refuses an Application %s as not found', async (_case, job, id) => {
    await expect(service.markSeen(member('olivia'), job, id)).rejects.toThrow(
      NotFoundException,
    );

    expect(repository.seenBy('olivia')).toEqual([]);
  });

  it('answers not found when the Member has just been removed from the company', async () => {
    await expect(
      service.markSeen(member('gone'), 'engineer', 'ada'),
    ).rejects.toThrow(NotFoundException);
  });
});
