import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewApplicationsSort } from '@repo/shared';
import type { CallerMembership, MemberRole } from '../companies/company.js';
import type { JobStatus, StageKind } from '../jobs/job.js';
import {
  type ApplicationStatus,
  EVENT_FOR_STAGE,
  STATUS_FOR_STAGE,
} from '../pipeline/pipeline.js';
import type {
  NewApplicationRecord,
  NewApplicationsQuery,
  OpenJob,
  OverviewApplication,
  OverviewDraft,
  WaitingForRatingQuery,
} from './overview.js';
import { OverviewRepository } from './overview.repository.js';
import { OverviewService } from './overview.service.js';

// The pattern of src/jobs/jobs.service.spec.ts: the real service with only the repository swapped
// for a hand-written in-memory fake. No policy is wired because reading the overview has none:
// CompanyMemberGuard is the access check and the service decides what a role gets.

type PublicApi<T> = { [K in keyof T]: T[K] };

interface SeededApplication {
  companyId: string;
  status: ApplicationStatus;
  /** `applications.screening_rejected`: still where a reject Screening rule put it. */
  screeningRejected: boolean;
  row: Omit<NewApplicationRecord, 'status'>;
}

interface SeededJob extends OverviewDraft {
  companyId: string;
  status: JobStatus;
  createdAt: Date;
  /** When it was last opened; null for a draft. */
  openedAt: Date | null;
  lastApplicationAt: Date | null;
}

/** The order of New applications: newest submitted first, the higher id first at the same instant. */
const newestFirst = (
  a: { id: string; submittedAt: Date },
  b: { id: string; submittedAt: Date },
) =>
  b.submittedAt.getTime() - a.submittedAt.getTime() || b.id.localeCompare(a.id);

/** `newestFirst`, after the Job title when sorted by it. */
const sortedBy =
  (sort?: NewApplicationsSort) =>
  (
    a: Omit<NewApplicationRecord, 'status'>,
    b: Omit<NewApplicationRecord, 'status'>,
  ) =>
    (sort
      ? a.job.title.localeCompare(b.job.title) * (sort === 'job_asc' ? 1 : -1)
      : 0) || newestFirst(a, b);

/** Holds only Applications of open Jobs: that filter is the real query's. */
class InMemoryOverviewRepository implements PublicApi<OverviewRepository> {
  private readonly viewers = new Map<
    string,
    { membershipId: string; applicationsSeenBefore: Date }
  >();
  private readonly applications: SeededApplication[] = [];
  private readonly views: { membershipId: string; applicationId: string }[] =
    [];
  /** Application id to the interview Stage it sits in. */
  private readonly inInterviewStage = new Map<string, string>();
  private readonly ratings: { userId: string; applicationId: string }[] = [];
  private readonly jobs: SeededJob[] = [];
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
      status: 'active',
      screeningRejected: false,
      row: {
        id,
        submittedAt: new Date(submittedAt),
        candidate: { name: candidateName },
        events: [],
        flags: [],
        job: {
          title: jobTitle,
          slug: jobTitle.toLowerCase().replaceAll(' ', '-'),
        },
      },
    });
    return id;
  }

  /** Test setup: a Job of the company, whatever its status. */
  seedJob(
    companyId: string,
    title: string,
    status: JobStatus,
    createdAt = '2026-01-10T00:00:00Z',
  ): void {
    this.jobs.push({
      companyId,
      title,
      slug: title.toLowerCase().replaceAll(' ', '-'),
      status,
      createdAt: new Date(createdAt),
      openedAt: status === 'draft' ? null : new Date(createdAt),
      lastApplicationAt: null,
    });
  }

  /** Test setup: an open Job, when it was (re)opened and when its last Application arrived. */
  seedOpenJob(
    companyId: string,
    title: string,
    openedAt: string,
    lastApplicationAt: string | null = null,
  ): void {
    this.jobs.push({
      companyId,
      title,
      slug: title.toLowerCase().replaceAll(' ', '-'),
      status: 'open',
      createdAt: new Date(openedAt),
      openedAt: new Date(openedAt),
      lastApplicationAt: lastApplicationAt ? new Date(lastApplicationAt) : null,
    });
  }

  /** Test setup: the flag Screening rules that fired on the Application at submit. */
  seedFlags(applicationId: string, ...reasons: string[]): void {
    this.find(applicationId).row.flags = reasons.map((reason, index) => ({
      ruleId: `rule-${index + 1}`,
      questionKey: `question-${index + 1}`,
      questionLabel: `Question ${index + 1}`,
      reason,
    }));
  }

  /**
   * Test setup: a reject Screening rule fired at submit, which left the Application rejected
   * with an `auto_rejected` event, as `ApplicationsService.submit` does.
   */
  seedAutoRejection(applicationId: string, ...reasons: string[]): void {
    const application = this.find(applicationId);
    application.status = 'rejected';
    application.screeningRejected = true;
    application.row.events.push({
      type: 'auto_rejected',
      data: {
        rules: reasons.map((reason, index) => ({
          ruleId: `reject-rule-${index + 1}`,
          questionKey: `question-${index + 1}`,
          questionLabel: `Question ${index + 1}`,
          outcome: 'reject',
          reason,
        })),
      },
    });
  }

  /** Test setup: the same with the older event data, `{ fieldKey, fieldLabel }`, without a reason. */
  seedOldAutoRejection(applicationId: string, fieldLabel: string): void {
    const application = this.find(applicationId);
    application.status = 'rejected';
    application.screeningRejected = true;
    application.row.events.push({
      type: 'auto_rejected',
      data: { fieldKey: 'question-1', fieldLabel },
    });
  }

  /**
   * Test setup: a colleague moves the Application to a Stage of this kind, which sets its status,
   * clears `screeningRejected` and appends an event, as `PipelineRepository.move` does.
   */
  seedMove(applicationId: string, kind: StageKind): void {
    const application = this.find(applicationId);
    application.status = STATUS_FOR_STAGE[kind];
    application.screeningRejected = false;
    application.row.events.push({ type: EVENT_FOR_STAGE[kind], data: {} });
  }

  private find(applicationId: string): SeededApplication {
    return this.applications.find(
      (application) => application.row.id === applicationId,
    )!;
  }

  /** Test setup: the Member has a view row for the Application. */
  seedView(userId: string, applicationId: string): void {
    this.views.push({ membershipId: `membership-${userId}`, applicationId });
  }

  /** Test setup: the Application sits in a Stage whose public label is `interview`. */
  seedInterviewStage(...applicationIds: string[]): void {
    for (const id of applicationIds) {
      const { companyId, row } = this.find(id);
      this.inInterviewStage.set(id, `${companyId}:${row.job.slug}:interview`);
    }
  }

  /** Test setup: the Member has rated the Application. */
  seedRating(userId: string, applicationId: string): void {
    this.ratings.push({ userId, applicationId });
  }

  /** What CompanyMemberGuard reads of the Member on each request. */
  viewerOf(companyId: string, userId: string) {
    return this.viewers.get(`${companyId}:${userId}`);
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

  /** The fake holds only Applications of open Jobs, so the ids filter nothing here. */
  async findOpenJobIds(companyId: string): Promise<string[]> {
    return [`open-jobs-of-${companyId}`];
  }

  async findNewApplications(
    query: NewApplicationsQuery,
    limit: number,
    after?: string,
    sort?: NewApplicationsSort,
  ): Promise<NewApplicationRecord[]> {
    // The cursor row is looked up among all of the company's Applications: it may be seen by now.
    const last =
      after === undefined
        ? undefined
        : this.applications.find(
            ({ companyId, row }) =>
              companyId === query.companyId && row.id === after,
          )?.row;
    if (after !== undefined && !last) return [];
    const order = sortedBy(sort);
    return this.unseen(query)
      .sort(order)
      .filter((row) => !last || order(row, last) > 0)
      .slice(0, limit);
  }

  async countNewApplicationsUpTo(
    query: NewApplicationsQuery,
    upTo: number,
  ): Promise<number> {
    return Math.min(this.unseen(query).length, upTo);
  }

  async hasJobs(companyId: string): Promise<boolean> {
    return this.jobs.some((job) => job.companyId === companyId);
  }

  async findDrafts(companyId: string, limit: number): Promise<OverviewDraft[]> {
    return this.drafts(companyId)
      .slice(0, limit)
      .map(({ title, slug }) => ({ title, slug }));
  }

  async countDrafts(companyId: string): Promise<number> {
    return this.drafts(companyId).length;
  }

  private drafts(companyId: string) {
    return this.jobs
      .filter((job) => job.companyId === companyId && job.status === 'draft')
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findInterviewStageIds(companyId: string): Promise<string[]> {
    const ids = this.applications
      .filter((application) => application.companyId === companyId)
      .map(({ row }) => this.inInterviewStage.get(row.id))
      .filter((id) => id !== undefined);
    return [...new Set(ids)];
  }

  async findWaitingForRating(
    query: WaitingForRatingQuery,
    limit: number,
  ): Promise<OverviewApplication[]> {
    return this.waiting(query).slice(0, limit);
  }

  async countWaitingForRating(query: WaitingForRatingQuery): Promise<number> {
    return this.waiting(query).length;
  }

  private waiting({
    companyId,
    userId,
    interviewStageIds,
    excludedIds,
  }: WaitingForRatingQuery) {
    return this.applications
      .filter(
        (application) =>
          application.companyId === companyId &&
          application.status === 'active',
      )
      .map(({ row: { id, submittedAt, candidate, job } }) => ({
        id,
        submittedAt,
        candidate,
        job,
      }))
      .filter((row) =>
        interviewStageIds.includes(this.inInterviewStage.get(row.id) ?? ''),
      )
      .filter(
        (row) =>
          !this.ratings.some(
            (rating) =>
              rating.userId === userId && rating.applicationId === row.id,
          ),
      )
      .filter((row) => !excludedIds.includes(row.id))
      .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
  }

  async findOpenJobs(companyId: string): Promise<OpenJob[]> {
    return this.jobs
      .filter((job) => job.companyId === companyId && job.status === 'open')
      .map((job) => ({
        id: `job-${job.slug}`,
        title: job.title,
        slug: job.slug,
        openedAt: job.openedAt ?? job.createdAt,
        lastApplicationAt: job.lastApplicationAt,
      }));
  }

  private unseen({
    companyId,
    membershipId,
    submittedAfter,
    includeAutoRejected,
  }: NewApplicationsQuery) {
    return this.applications
      .filter((application) => application.companyId === companyId)
      .flatMap(({ status, screeningRejected, row }): NewApplicationRecord[] => {
        if (status === 'active') {
          return [{ ...row, status, events: [] }];
        }
        const events = row.events.filter(
          (event) => event.type === 'auto_rejected',
        );
        return includeAutoRejected && screeningRejected
          ? [{ ...row, status: 'rejected', events }]
          : [];
      })
      .filter((row) => row.submittedAt > submittedAfter)
      .filter(
        (row) =>
          !this.views.some(
            (view) =>
              view.membershipId === membershipId &&
              view.applicationId === row.id,
          ),
      )
      .sort(newestFirst);
  }
}

let repository: InMemoryOverviewRepository;

/** The membership as CompanyMemberGuard would read it now; for 'gone', one removed since. */
const member = (
  userId: string,
  role: MemberRole = 'owner',
  companyId = 'acme',
): CallerMembership => {
  const viewer = repository.viewerOf(companyId, userId);
  return {
    id: viewer?.membershipId ?? `membership-${userId}`,
    userId,
    role,
    applicationsSeenBefore: viewer?.applicationsSeenBefore ?? new Date(0),
    company: {
      id: companyId,
      name: companyId,
      slug: companyId,
      logoUrl: null,
      logoSource: null,
      brandColor: null,
    },
  };
};

describe('OverviewService', () => {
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

  describe('Markers on New applications', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
    });

    it('marks a flagged Application Flagged, with the rule reasons', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedFlags(ada, 'Years of experience was 2, minimum 5');

      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications.items[0]?.marker).toEqual({
        type: 'flagged',
        flags: [
          {
            ruleId: 'rule-1',
            questionKey: 'question-1',
            questionLabel: 'Question 1',
            reason: 'Years of experience was 2, minimum 5',
          },
        ],
      });
    });

    it('lists an Unseen auto-rejected Application, marked Rejected with the rule reasons', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedAutoRejection(
        ada,
        'Years of experience was 2, minimum 5',
        'Able to work on-site was No',
      );

      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications.total).toBe(1);
      expect(newApplications.items[0]?.marker).toEqual({
        type: 'rejected',
        reasons: [
          'Years of experience was 2, minimum 5',
          'Able to work on-site was No',
        ],
      });
    });

    it.each(['owner', 'admin', 'recruiter'] as const)(
      'shows auto-rejected Applications to a %s',
      async (role) => {
        const ada = repository.seedApplication(
          'acme',
          'Ada',
          '2026-02-01T09:00:00Z',
        );
        repository.seedAutoRejection(ada, 'Years of experience was 2');

        const { newApplications } = await service.get(member('olivia', role));

        expect(newApplications.total).toBe(1);
        expect(newApplications.items).toHaveLength(1);
      },
    );

    it('shows an interviewer no auto-rejected Application, in the rows or the count', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedAutoRejection(ada, 'Years of experience was 2');
      const grace = repository.seedApplication(
        'acme',
        'Grace',
        '2026-02-02T09:00:00Z',
      );
      repository.seedFlags(grace, 'Years of experience was 4');

      const { newApplications } = await service.get(
        member('olivia', 'interviewer'),
      );

      expect(newApplications.total).toBe(1);
      expect(newApplications.items.map((row) => row.candidate.name)).toEqual([
        'Grace',
      ]);
    });

    it('marks one that is both flagged and auto-rejected Rejected only', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedAutoRejection(ada, 'Years of experience was 2');
      repository.seedFlags(ada, 'Notice period was 90 days');

      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications.items[0]?.marker).toEqual({
        type: 'rejected',
        reasons: ['Years of experience was 2'],
      });
    });

    it('leaves out an Application a colleague rejected by hand, and a hired one', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedMove(ada, 'rejected');
      const grace = repository.seedApplication(
        'acme',
        'Grace',
        '2026-02-02T09:00:00Z',
      );
      repository.seedMove(grace, 'hired');

      await expect(service.get(member('olivia'))).resolves.toMatchObject({
        newApplications: { total: 0, items: [] },
      });
    });

    it('keeps an auto-rejected one a colleague moved back, without the Rejected marker', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedAutoRejection(ada, 'Years of experience was 2');
      repository.seedMove(ada, 'normal');

      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications.total).toBe(1);
      expect(newApplications.items[0]?.marker).toBeNull();
    });

    it('drops it again once a colleague then rejects it by hand', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedAutoRejection(ada, 'Years of experience was 2');
      repository.seedMove(ada, 'normal');
      repository.seedMove(ada, 'rejected');

      await expect(service.get(member('olivia'))).resolves.toMatchObject({
        newApplications: { total: 0, items: [] },
      });
    });

    it('gives the reason of an event from before Screening rules as the question it was about', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedOldAutoRejection(ada, 'Are you able to work on-site?');

      const { newApplications } = await service.get(member('olivia'));

      expect(newApplications.items[0]?.marker).toEqual({
        type: 'rejected',
        reasons: [
          'Their answer to “Are you able to work on-site?” matched a rule.',
        ],
      });
    });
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
            marker: null,
          },
          {
            id: ada,
            submittedAt: new Date('2026-02-01T09:00:00Z'),
            candidate: { name: 'Ada' },
            job: { title: 'Engineer', slug: 'engineer' },
            marker: null,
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

    it.each([
      { unseen: 99, total: 99 },
      // 100 is where counting stops: it means "more than 99".
      { unseen: 100, total: 100 },
      { unseen: 130, total: 100 },
    ])(
      'answers a total of $total for $unseen Unseen Applications',
      async ({ unseen, total }) => {
        for (let i = 0; i < unseen; i++) {
          repository.seedApplication(
            'acme',
            `Candidate ${i}`,
            '2026-02-01T09:00:00Z',
          );
        }

        const { newApplications } = await service.get(member('olivia'));

        expect(newApplications.total).toBe(total);
        expect(newApplications.items).toHaveLength(5);
      },
    );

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

      await expect(service.get(member('olivia'))).resolves.toMatchObject({
        newApplications: { total: 0, items: [] },
      });
      await expect(
        service.get(member('rita', 'recruiter')),
      ).resolves.toMatchObject({ newApplications: { total: 1 } });
    });

    it('keeps the section, empty, when there is nothing new', async () => {
      await expect(service.get(member('olivia'))).resolves.toMatchObject({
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
  });

  describe('Waiting for your rating', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'ivan', '2026-03-01T00:00:00Z');
    });

    it('lists the Applications in an interview Stage oldest first, also those submitted before the Member joined', async () => {
      const grace = repository.seedApplication(
        'acme',
        'Grace',
        '2026-02-02T09:00:00Z',
        'Product Designer',
      );
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
        'Engineer',
      );
      repository.seedApplication('acme', 'Screened', '2026-02-01T08:00:00Z');
      repository.seedInterviewStage(grace, ada);

      const { waitingForRating } = await service.get(
        member('ivan', 'interviewer'),
      );

      expect(waitingForRating).toEqual({
        total: 2,
        items: [
          {
            id: ada,
            submittedAt: new Date('2026-02-01T09:00:00Z'),
            candidate: { name: 'Ada' },
            job: { title: 'Engineer', slug: 'engineer' },
          },
          {
            id: grace,
            submittedAt: new Date('2026-02-02T09:00:00Z'),
            candidate: { name: 'Grace' },
            job: { title: 'Product Designer', slug: 'product-designer' },
          },
        ],
      });
    });

    /** Submitted before Ivan joined, so never under New applications. */
    const seedToRate = (name: string, submittedAt: string) => {
      const id = repository.seedApplication('acme', name, submittedAt);
      repository.seedInterviewStage(id);
      return id;
    };

    const names = (rows: OverviewApplication[] = []) =>
      rows.map((row) => row.candidate.name);

    it.each(['owner', 'admin', 'recruiter'] as const)(
      'is not given to a %s',
      async (role) => {
        seedToRate('Ada', '2026-02-01T09:00:00Z');

        const overview = await service.get(member('ivan', role));

        expect(overview).not.toHaveProperty('waitingForRating');
      },
    );

    it('shows the 5 oldest and counts all of them', async () => {
      for (const day of ['07', '06', '05', '04', '03', '02', '01']) {
        seedToRate(`Candidate ${day}`, `2026-02-${day}T09:00:00Z`);
      }

      const { waitingForRating } = await service.get(
        member('ivan', 'interviewer'),
      );

      expect(waitingForRating?.total).toBe(7);
      expect(names(waitingForRating?.items)).toEqual([
        'Candidate 01',
        'Candidate 02',
        'Candidate 03',
        'Candidate 04',
        'Candidate 05',
      ]);
    });

    it('skips only what New applications shows, not every Unseen one, and counts what is left', async () => {
      for (const day of ['01', '02', '03', '04', '05', '06', '07']) {
        seedToRate(`Unseen ${day}`, `2026-03-${day}T09:00:00Z`);
      }

      const { newApplications, waitingForRating } = await service.get(
        member('ivan', 'interviewer'),
      );

      expect(names(newApplications.items)).toEqual([
        'Unseen 07',
        'Unseen 06',
        'Unseen 05',
        'Unseen 04',
        'Unseen 03',
      ]);
      expect(waitingForRating?.total).toBe(2);
      expect(names(waitingForRating?.items)).toEqual([
        'Unseen 01',
        'Unseen 02',
      ]);
    });

    it('drops an Application once the Member rates it, whatever colleagues rated', async () => {
      const ada = seedToRate('Ada', '2026-02-01T09:00:00Z');
      const grace = seedToRate('Grace', '2026-02-02T09:00:00Z');
      repository.seedRating('rita', grace);
      repository.seedRating('ivan', ada);

      const { waitingForRating } = await service.get(
        member('ivan', 'interviewer'),
      );

      expect(waitingForRating?.total).toBe(1);
      expect(names(waitingForRating?.items)).toEqual(['Grace']);
    });

    it('is empty when there is nothing to rate', async () => {
      repository.seedRating('ivan', seedToRate('Ada', '2026-02-01T09:00:00Z'));

      const { waitingForRating } = await service.get(
        member('ivan', 'interviewer'),
      );

      expect(waitingForRating).toEqual({ total: 0, items: [] });
    });

    it('reads no Application when the company has no interview Stage', async () => {
      repository.seedApplication('acme', 'Ada', '2026-02-01T09:00:00Z');
      const rows = vi.spyOn(repository, 'findWaitingForRating');
      const total = vi.spyOn(repository, 'countWaitingForRating');

      const { waitingForRating } = await service.get(
        member('ivan', 'interviewer'),
      );

      expect(waitingForRating).toEqual({ total: 0, items: [] });
      expect(rows).not.toHaveBeenCalled();
      expect(total).not.toHaveBeenCalled();
    });
  });

  describe('Unfinished drafts', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
    });

    it('lists the draft Jobs of the company newest first, with the title and slug', async () => {
      repository.seedJob('acme', 'Engineer', 'draft', '2026-02-01T00:00:00Z');
      repository.seedJob('acme', 'Designer', 'draft', '2026-02-02T00:00:00Z');
      repository.seedJob('acme', 'Recruiter', 'open', '2026-02-03T00:00:00Z');
      repository.seedJob('acme', 'Writer', 'closed', '2026-02-04T00:00:00Z');
      repository.seedJob('globex', 'Chemist', 'draft', '2026-02-05T00:00:00Z');

      const { unfinishedDrafts } = await service.get(member('olivia'));

      expect(unfinishedDrafts).toEqual({
        total: 2,
        items: [
          { title: 'Designer', slug: 'designer' },
          { title: 'Engineer', slug: 'engineer' },
        ],
      });
    });

    it('shows the 5 newest drafts and counts all of them', async () => {
      for (const day of ['01', '02', '03', '04', '05', '06', '07']) {
        repository.seedJob(
          'acme',
          `Draft ${day}`,
          'draft',
          `2026-02-${day}T00:00:00Z`,
        );
      }

      const { unfinishedDrafts } = await service.get(member('olivia'));

      expect(unfinishedDrafts?.total).toBe(7);
      expect(unfinishedDrafts?.items.map((job) => job.title)).toEqual([
        'Draft 07',
        'Draft 06',
        'Draft 05',
        'Draft 04',
        'Draft 03',
      ]);
    });

    it.each(['owner', 'admin', 'recruiter'] as const)(
      'gives the drafts to a %s',
      async (role) => {
        repository.seedJob('acme', 'Engineer', 'draft');

        const { unfinishedDrafts } = await service.get(member('olivia', role));

        expect(unfinishedDrafts?.total).toBe(1);
      },
    );

    it('gives an interviewer no drafts section at all', async () => {
      repository.seedJob('acme', 'Engineer', 'draft');

      const overview = await service.get(member('olivia', 'interviewer'));

      expect(overview).not.toHaveProperty('unfinishedDrafts');
    });
  });

  describe('Totals', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'ivan', '2026-03-01T00:00:00Z');
    });

    // Each list's limit is 5: empty, part-full and full, and more than full.
    const sizes = [
      { rows: 0, counted: 0 },
      { rows: 4, counted: 0 },
      { rows: 5, counted: 1 },
      { rows: 7, counted: 1 },
    ];

    it.each(sizes)(
      'with $rows New applications, counts them $counted times',
      async ({ rows, counted }) => {
        for (let i = 0; i < rows; i++) {
          repository.seedApplication(
            'acme',
            `New ${i}`,
            '2026-04-01T09:00:00Z',
          );
        }
        const count = vi.spyOn(repository, 'countNewApplicationsUpTo');

        const { newApplications } = await service.get(member('ivan'));

        expect(newApplications.total).toBe(rows);
        expect(newApplications.items).toHaveLength(Math.min(rows, 5));
        expect(count).toHaveBeenCalledTimes(counted);
      },
    );

    it.each(sizes)(
      'with $rows Applications Waiting for your rating, counts them $counted times',
      async ({ rows, counted }) => {
        // Submitted before the Member joined, so none of them is a New application.
        for (let i = 0; i < rows; i++) {
          const id = repository.seedApplication(
            'acme',
            `Waiting ${i}`,
            '2026-02-01T09:00:00Z',
          );
          repository.seedInterviewStage(id);
        }
        const count = vi.spyOn(repository, 'countWaitingForRating');

        const { waitingForRating } = await service.get(
          member('ivan', 'interviewer'),
        );

        expect(waitingForRating?.total).toBe(rows);
        expect(waitingForRating?.items).toHaveLength(Math.min(rows, 5));
        expect(count).toHaveBeenCalledTimes(counted);
      },
    );

    it.each(sizes)(
      'with $rows drafts, counts them $counted times',
      async ({ rows, counted }) => {
        for (let i = 0; i < rows; i++) {
          repository.seedJob('acme', `Draft ${i}`, 'draft');
        }
        const count = vi.spyOn(repository, 'countDrafts');

        const { unfinishedDrafts } = await service.get(member('ivan'));

        expect(unfinishedDrafts?.total).toBe(rows);
        expect(unfinishedDrafts?.items).toHaveLength(Math.min(rows, 5));
        expect(count).toHaveBeenCalledTimes(counted);
      },
    );
  });

  describe('Open Jobs', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'ivan', '2026-01-01T00:00:00Z');
    });

    it.each(['owner', 'interviewer'] as const)(
      'are read once for the whole overview of a %s',
      async (role) => {
        repository.seedOpenJob('acme', 'Engineer', '2026-02-01T00:00:00Z');
        const jobs = vi.spyOn(repository, 'findOpenJobs');
        const ids = vi.spyOn(repository, 'findOpenJobIds');
        const stages = vi.spyOn(repository, 'findInterviewStageIds');

        await service.get(member('ivan', role));

        expect(jobs).toHaveBeenCalledOnce();
        expect(ids).not.toHaveBeenCalled();
        // The interview Stages are looked up among the Jobs already read.
        expect(stages.mock.calls).toEqual(
          role === 'interviewer' ? [['acme', ['job-engineer']]] : [],
        );
      },
    );

    it('answer by themselves that the company has a Job', async () => {
      repository.seedOpenJob('acme', 'Engineer', '2026-02-01T00:00:00Z');
      const anyJob = vi.spyOn(repository, 'hasJobs');

      const { hasJobs } = await service.get(member('ivan'));

      expect(hasJobs).toBe(true);
      expect(anyJob).not.toHaveBeenCalled();
    });

    it('are listed under Recent jobs without their ids', async () => {
      repository.seedOpenJob('acme', 'Engineer', '2026-02-01T00:00:00Z');

      const { recentJobs } = await service.get(member('ivan', 'interviewer'));

      expect(recentJobs).toStrictEqual([
        {
          title: 'Engineer',
          slug: 'engineer',
          openedAt: new Date('2026-02-01T00:00:00Z'),
          lastApplicationAt: null,
        },
      ]);
    });
  });

  describe('A company with no Jobs', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
    });

    it.each(['owner', 'admin', 'recruiter', 'interviewer'] as const)(
      'is told apart for a %s',
      async (role) => {
        repository.seedJob('globex', 'Chemist', 'open');

        const overview = await service.get(member('olivia', role));

        expect(overview.hasJobs).toBe(false);
      },
    );

    it.each(['draft', 'open', 'closed'] as const)(
      'is not one whose only Job is %s',
      async (status) => {
        repository.seedJob('acme', 'Engineer', status);

        const overview = await service.get(member('olivia', 'interviewer'));

        expect(overview.hasJobs).toBe(true);
      },
    );
  });

  describe('All new applications, 25 at a time', () => {
    beforeEach(() => {
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
    });

    /** `count` Applications a minute apart, returned newest first: the order they are listed in. */
    const seedApplications = (count: number) =>
      Array.from({ length: count }, (_, minute) =>
        repository.seedApplication(
          'acme',
          `Candidate ${minute}`,
          new Date(Date.UTC(2026, 1, 1, 9, minute)).toISOString(),
        ),
      ).reverse();

    const ids = (page: { items: { id: string }[] }) =>
      page.items.map((row) => row.id);

    it('lists the newest 25, and "Load more" from the last one lists the rest', async () => {
      const newestFirst = seedApplications(30);

      const first = await service.newApplications(member('olivia'));

      expect(ids(first)).toEqual(newestFirst.slice(0, 25));
      expect(first.nextCursor).toBe(newestFirst[24]);

      const second = await service.newApplications(
        member('olivia'),
        first.nextCursor!,
      );

      expect(ids(second)).toEqual(newestFirst.slice(25));
      expect(second.nextCursor).toBeNull();
    });

    it('sorts by Job title in either direction, newest first within a Job', async () => {
      const seed = (job: string, day: number) =>
        repository.seedApplication(
          'acme',
          `${job} ${day}`,
          `2026-02-0${day}T09:00:00Z`,
          job,
        );
      const designerOld = seed('Designer', 1);
      const engineer = seed('Engineer', 2);
      const designerNew = seed('Designer', 3);

      const up = await service.newApplications(
        member('olivia'),
        undefined,
        'job_asc',
      );
      const down = await service.newApplications(
        member('olivia'),
        undefined,
        'job_desc',
      );

      expect(ids(up)).toEqual([designerNew, designerOld, engineer]);
      expect(ids(down)).toEqual([engineer, designerNew, designerOld]);
    });

    it('"Load more" carries on in Job order', async () => {
      const seeded = Array.from({ length: 60 }, (_, index) =>
        repository.seedApplication(
          'acme',
          `Candidate ${index}`,
          new Date(Date.UTC(2026, 1, 1, 9, index)).toISOString(),
          ['Designer', 'Engineer', 'Writer'][index % 3],
        ),
      );

      const listed: string[] = [];
      let after: string | undefined;
      do {
        const page = await service.newApplications(
          member('olivia'),
          after,
          'job_asc',
        );
        listed.push(...ids(page));
        after = page.nextCursor ?? undefined;
      } while (after !== undefined);

      const newest = (remainder: number) =>
        seeded.filter((_, index) => index % 3 === remainder).reverse();
      expect(listed).toEqual([...newest(0), ...newest(1), ...newest(2)]);
    });

    it('offers no next page when there are exactly 25', async () => {
      seedApplications(25);

      const page = await service.newApplications(member('olivia'));

      expect(page.items).toHaveLength(25);
      expect(page.nextCursor).toBeNull();
    });

    it('skips and repeats none when rows are opened before loading more, the last one shown included', async () => {
      const newestFirst = seedApplications(60);
      const first = await service.newApplications(member('olivia'));

      // Opened: two rows already shown, the one the cursor points at, and one not loaded yet.
      for (const opened of [0, 10, 24, 30]) {
        repository.seedView('olivia', newestFirst[opened]!);
      }
      const second = await service.newApplications(
        member('olivia'),
        first.nextCursor!,
      );
      const third = await service.newApplications(
        member('olivia'),
        second.nextCursor!,
      );

      expect([...ids(second), ...ids(third)]).toEqual(
        newestFirst.slice(25).filter((id) => id !== newestFirst[30]),
      );
      expect(third.nextCursor).toBeNull();
    });

    it('skips and repeats none of the Applications submitted at the same instant', async () => {
      const seeded = Array.from({ length: 60 }, (_, index) =>
        repository.seedApplication(
          'acme',
          `Candidate ${index}`,
          '2026-02-01T09:00:00Z',
        ),
      );

      const listed: string[] = [];
      let after: string | undefined;
      do {
        const page = await service.newApplications(member('olivia'), after);
        listed.push(...ids(page));
        after = page.nextCursor ?? undefined;
      } while (after !== undefined);

      expect(listed).toHaveLength(60);
      expect(new Set(listed)).toEqual(new Set(seeded));
    });

    it('has the same markers as the overview, and no auto-rejected one for an interviewer', async () => {
      const ada = repository.seedApplication(
        'acme',
        'Ada',
        '2026-02-01T09:00:00Z',
      );
      repository.seedAutoRejection(ada, 'Years of experience was 2');
      const grace = repository.seedApplication(
        'acme',
        'Grace',
        '2026-02-02T09:00:00Z',
      );
      repository.seedFlags(grace, 'Years of experience was 4');

      const owner = await service.newApplications(member('olivia'));
      const interviewer = await service.newApplications(
        member('olivia', 'interviewer'),
      );

      expect(owner.items.map((row) => row.marker?.type)).toEqual([
        'flagged',
        'rejected',
      ]);
      expect(ids(interviewer)).toEqual([grace]);
    });

    it('is empty when there is nothing new', async () => {
      await expect(service.newApplications(member('olivia'))).resolves.toEqual({
        items: [],
        nextCursor: null,
      });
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

      await expect(service.get(member('olivia'))).resolves.toMatchObject({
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

  describe('Recent jobs', () => {
    beforeEach(() => {
      // Nothing below is 14 days old yet, so no Job is quiet.
      vi.useFakeTimers({
        toFake: ['Date'],
        now: new Date('2026-03-10T00:00:00Z'),
      });
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('lists 3 open Jobs, ordered by the later of the date opened and the last Application', async () => {
      // Opened long ago, but applied to most recently.
      repository.seedOpenJob(
        'acme',
        'Engineer',
        '2026-01-05T00:00:00Z',
        '2026-03-09T00:00:00Z',
      );
      // No Applications: the date opened places it.
      repository.seedOpenJob('acme', 'Designer', '2026-03-08T00:00:00Z');
      // Reopened after its last Application: the date opened places it.
      repository.seedOpenJob(
        'acme',
        'Writer',
        '2026-03-07T00:00:00Z',
        '2026-02-01T00:00:00Z',
      );
      repository.seedOpenJob(
        'acme',
        'Analyst',
        '2026-03-01T00:00:00Z',
        '2026-03-06T00:00:00Z',
      );
      repository.seedOpenJob('globex', 'Spy', '2026-03-10T00:00:00Z');

      const { recentJobs } = await service.get(member('olivia'));

      expect(recentJobs).toEqual([
        {
          title: 'Engineer',
          slug: 'engineer',
          openedAt: new Date('2026-01-05T00:00:00Z'),
          lastApplicationAt: new Date('2026-03-09T00:00:00Z'),
        },
        {
          title: 'Designer',
          slug: 'designer',
          openedAt: new Date('2026-03-08T00:00:00Z'),
          lastApplicationAt: null,
        },
        {
          title: 'Writer',
          slug: 'writer',
          openedAt: new Date('2026-03-07T00:00:00Z'),
          lastApplicationAt: new Date('2026-02-01T00:00:00Z'),
        },
      ]);
    });
  });

  describe('Quiet jobs', () => {
    // 14 days before this is 2026-03-06T12:00:00Z.
    const now = new Date('2026-03-20T12:00:00Z');

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now });
      repository.seedMember('acme', 'olivia', '2026-01-01T00:00:00Z');
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const quietTitles = async (role: MemberRole = 'owner') => {
      const { quietJobs } = await service.get(member('olivia', role));
      return quietJobs?.items.map((job) => job.title);
    };

    it('takes an open Job 14 days after it was opened with no Application, and not a moment before', async () => {
      repository.seedOpenJob('acme', 'Due', '2026-03-06T12:00:00Z');
      repository.seedOpenJob('acme', 'Too new', '2026-03-06T12:00:01Z');

      await expect(quietTitles()).resolves.toEqual(['Due']);
    });

    it('takes a Job whose last Application is 14 days old, and not a moment newer', async () => {
      repository.seedOpenJob(
        'acme',
        'Due',
        '2026-01-01T00:00:00Z',
        '2026-03-06T12:00:00Z',
      );
      repository.seedOpenJob(
        'acme',
        'Still moving',
        '2026-01-01T00:00:00Z',
        '2026-03-06T12:00:01Z',
      );

      await expect(quietTitles()).resolves.toEqual(['Due']);
    });

    it('counts a reopened Job from when it was reopened, not from its earlier Applications', async () => {
      repository.seedOpenJob(
        'acme',
        'Reopened',
        '2026-03-19T00:00:00Z',
        '2026-01-15T00:00:00Z',
      );

      await expect(quietTitles()).resolves.toEqual([]);
    });

    it('shows the 5 longest quiet first and counts all of them', async () => {
      for (const day of ['04', '02', '06', '01', '05', '03']) {
        repository.seedOpenJob(
          'acme',
          `Job ${day}`,
          `2026-02-${day}T00:00:00Z`,
        );
      }

      const { quietJobs } = await service.get(member('olivia'));

      expect(quietJobs).toEqual({
        total: 6,
        items: ['01', '02', '03', '04', '05'].map((day) => ({
          title: `Job ${day}`,
          slug: `job-${day}`,
        })),
      });
    });

    it('leaves a Job showing under Quiet jobs out of Recent jobs, but not one past the first 5', async () => {
      for (const day of ['01', '02', '03', '04', '05', '06']) {
        repository.seedOpenJob(
          'acme',
          `Quiet ${day}`,
          `2026-02-${day}T00:00:00Z`,
        );
      }
      repository.seedOpenJob('acme', 'Busy', '2026-03-19T00:00:00Z');

      const { recentJobs } = await service.get(member('olivia'));

      // Quiet 01 to 05 are showing under Quiet jobs; 06 is quiet but not on screen there.
      expect(recentJobs.map((job) => job.title)).toEqual(['Busy', 'Quiet 06']);
    });

    it.each(['owner', 'admin', 'recruiter'] as const)(
      'gives the list to a %s',
      async (role) => {
        repository.seedOpenJob('acme', 'Due', '2026-02-01T00:00:00Z');

        await expect(quietTitles(role)).resolves.toEqual(['Due']);
      },
    );

    it('gives an interviewer no quiet list, so their recent jobs include quiet ones', async () => {
      repository.seedOpenJob('acme', 'Due', '2026-02-01T00:00:00Z');

      const overview = await service.get(member('olivia', 'interviewer'));

      expect(overview.quietJobs).toBeUndefined();
      expect(overview.recentJobs.map((job) => job.title)).toEqual(['Due']);
    });
  });
});
