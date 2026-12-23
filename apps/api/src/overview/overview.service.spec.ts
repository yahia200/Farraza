import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberRole, Membership } from '../companies/company.js';
import type {
  NewApplicationsQuery,
  OverviewApplication,
  OverviewViewer,
} from './overview.js';
import { OverviewRepository } from './overview.repository.js';
import { OverviewService } from './overview.service.js';

// The pattern of src/jobs/jobs.service.spec.ts: the real service with only the repository swapped
// for a hand-written in-memory fake. No policy is wired because reading the overview has none:
// CompanyMemberGuard is the access check and the service decides what a role gets.

type PublicApi<T> = { [K in keyof T]: T[K] };

interface SeededApplication {
  companyId: string;
  row: OverviewApplication;
}

/** Holds only active Applications of open Jobs: those two filters are the real query's. */
class InMemoryOverviewRepository implements PublicApi<OverviewRepository> {
  private readonly viewers = new Map<string, OverviewViewer>();
  private readonly applications: SeededApplication[] = [];
  private readonly views: { membershipId: string; applicationId: string }[] =
    [];
  private nextId = 1;

  /** Test setup: a Member of the company who joined at `joinedAt`. */
  seedMember(companyId: string, userId: string, joinedAt: string): void {
    this.viewers.set(`${companyId}:${userId}`, {
      membershipId: `membership-${userId}`,
      applicationsSeenBefore: new Date(joinedAt),
    });
  }

  /** Test setup: an Application to an open Job. */
  seedApplication(
    companyId: string,
    candidateName: string,
    submittedAt: string,
    jobTitle = 'Engineer',
  ) {
    const id = `application-${this.nextId++}`;
    this.applications.push({
      companyId,
      row: {
        id,
        submittedAt: new Date(submittedAt),
        candidate: { name: candidateName },
        job: {
          title: jobTitle,
          slug: jobTitle.toLowerCase().replaceAll(' ', '-'),
        },
      },
    });
    return id;
  }

  /** Test setup: the Member has a view row for the Application. */
  seedView(userId: string, applicationId: string): void {
    this.views.push({ membershipId: `membership-${userId}`, applicationId });
  }

  async findViewer(
    companyId: string,
    userId: string,
  ): Promise<OverviewViewer | null> {
    return this.viewers.get(`${companyId}:${userId}`) ?? null;
  }

  async markAllSeen(
    companyId: string,
    userId: string,
    seenBefore: Date,
  ): Promise<boolean> {
    const viewer = this.viewers.get(`${companyId}:${userId}`);
    if (!viewer) return false;
    this.viewers.set(`${companyId}:${userId}`, {
      ...viewer,
      applicationsSeenBefore: seenBefore,
    });
    return true;
  }

  async findNewApplications(
    query: NewApplicationsQuery,
    limit: number,
  ): Promise<OverviewApplication[]> {
    return this.unseen(query).slice(0, limit);
  }

  async countNewApplications(query: NewApplicationsQuery): Promise<number> {
    return this.unseen(query).length;
  }

  private unseen({
    companyId,
    membershipId,
    submittedAfter,
  }: NewApplicationsQuery) {
    return this.applications
      .filter((application) => application.companyId === companyId)
      .map((application) => application.row)
      .filter((row) => row.submittedAt > submittedAfter)
      .filter(
        (row) =>
          !this.views.some(
            (view) =>
              view.membershipId === membershipId &&
              view.applicationId === row.id,
          ),
      )
      .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
  }
}

const member = (
  userId: string,
  role: MemberRole = 'owner',
  companyId = 'acme',
): Membership => ({
  userId,
  role,
  company: {
    id: companyId,
    name: companyId,
    slug: companyId,
    logoUrl: null,
    logoSource: null,
    brandColor: null,
  },
});

describe('OverviewService', () => {
  let repository: InMemoryOverviewRepository;
  let service: OverviewService;

  beforeEach(async () => {
    repository = new InMemoryOverviewRepository();
    const moduleRef = await Test.createTestingModule({
      providers: [
        OverviewService,
        { provide: OverviewRepository, useValue: repository },
      ],
    }).compile();
    service = moduleRef.get(OverviewService);
  });

  describe('New applications', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
    });

    it('lists the Unseen Applications newest first, with the Candidate, the Job and when it was submitted', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
        'Engineer',
      );
      const grace = repository.seedApplication(
        'acme',
        'Grace',
        '2026-02-02T09:00:00Z',
        'Product Designer',
      );

      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications).toEqual({
        total: 2,
        items: [
          {
            id: grace,
            submittedAt: new Date('2026-02-02T09:00:00Z'),
            candidate: { name: 'Grace' },
            job: { title: 'Product Designer', slug: 'product-designer' },
          },
          {
            id: ada,
            submittedAt: new Date('2026-02-01T09:00:00Z'),
            candidate: { name: 'Ada' },
            job: { title: 'Engineer', slug: 'engineer' },
          },
        ],
      });
    });

    it('shows the 5 newest and counts all of them', async () => {
      for (const day of ['01', '02', '03', '04', '05', '06', '07']) {
        repository.seedApplication(
          'acme',
          `Candidate ${day}`,
          `2026-02-${day}T09:00:00Z`,
        );
      }

      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications.total).toBe(7);
      expect(newApplications.items.map((row) => row.candidate.name)).toEqual([
        'Candidate 07',
        'Candidate 06',
        'Candidate 05',
        'Candidate 04',
        'Candidate 03',
      ]);
    });

    it('does not list or count what was submitted before the Member joined', async () => {
      repository.seedMember('acme', 'late', '2026-03-01T00:00:00Z');
      repository.seedApplication('acme', 'Before', '2026-02-28T23:59:59Z');
      repository.seedApplication(
        'acme',
        'At the same instant',
        '2026-03-01T00:00:00Z',
      );
      repository.seedApplication('acme', 'After', '2026-03-01T00:00:01Z');

      const { newApplications } = await service.get(member('late'));

      expect(newApplications.total).toBe(1);
      expect(newApplications.items.map((row) => row.candidate.name)).toEqual([
        'After',
      ]);
    });

    it('drops an Application the Member has seen, and only from their own list', async () => {
      repository.seedMember('acme', 'rita', '2026-01-01T00:00:00Z');
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedView('olivia', ada);

      await expect(service.get(member('olivia'))).resolves.toEqual({
        newApplications: { total: 0, items: [] },
      });
      await expect(
        service.get(member('rita', 'recruiter')),
      ).resolves.toMatchObject({ newApplications: { total: 1 } });
    });

    it('keeps the section, empty, when there is nothing new', async () => {
      await expect(service.get(member('olivia'))).resolves.toEqual({
        newApplications: { total: 0, items: [] },
      });
    });

    it.each(['owner', 'admin', 'recruiter', 'interviewer'] as const)(
      'gives the list to a %s',
      async (role) => {
        repository.seedApplication('acme', 'Ada', '2026-02-01T09:00:00Z');

        const { newApplications } = await service.get(member('olivia', role));

        expect(newApplications.total).toBe(1);
      },
    );

    it('answers not found when the Member has just been removed from the company', async () => {
      await expect(service.get(member('gone'))).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('Mark all as seen', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-04-01T12:00:00Z'));
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
      repository.seedApplication('acme', 'Ada', '2026-02-01T09:00:00Z');
      repository.seedApplication('acme', 'Grace', '2026-02-02T09:00:00Z');
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('empties the list and its count, and lists what is submitted afterwards', async () => {
      await service.markAllSeen(member('olivia'));

      await expect(service.get(member('olivia'))).resolves.toEqual({
        newApplications: { total: 0, items: [] },
      });

      repository.seedApplication('acme', 'Linus', '2026-04-01T12:00:01Z');
      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications.total).toBe(1);
      expect(newApplications.items.map((row) => row.candidate.name)).toEqual([
        'Linus',
      ]);
    });

    it("leaves a colleague's list as it was", async () => {
      repository.seedMember('acme', 'rita', '2026-01-01T00:00:00Z');

      await service.markAllSeen(member('olivia', 'interviewer'));

      await expect(service.get(member('rita'))).resolves.toMatchObject({
        newApplications: { total: 2 },
      });
    });

    it('answers not found when the Member has just been removed from the company', async () => {
      await expect(service.markAllSeen(member('gone'))).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
