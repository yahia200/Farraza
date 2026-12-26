import { NotFoundException } from '@nestjs/common';
import type { AuthorizationService } from '@nestjs/authorization';
import { parseFormFields, type Answers, type FormFields } from '@repo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MemberRole, Membership } from '../companies/company.js';
import type { FormVersion } from '../forms/form.js';
import type { FormsRepository } from '../forms/forms.repository.js';
import type { JobWithStages } from '../jobs/job.js';
import type { JobsService } from '../jobs/jobs.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { CardRow, CardRowWithAnswers, MatchScoreSummary } from './pipeline.js';
import type { PipelineRepository } from './pipeline.repository.js';
import { PipelineService } from './pipeline.service.js';

// The board (`PipelineService.board`) and its Highlighted answers, through the service. The real
// PipelineService runs against hand-written in-memory fakes (the pattern of pipeline.files.spec.ts).
// The fake repository mirrors the SQL rules that matter here: cards are a job's Applications, newest
// first, and form versions are looked up by id within the job's company and job. It also counts
// what was read, so a spec can say that answers were not read at all. Those rules are checked
// against the real database by hand.

type PublicApi<T> = { [K in keyof T]: T[K] };

interface StoredApplication extends CardRowWithAnswers {
  companyId: string;
  jobId: string;
}

class InMemoryPipelineRepository implements Pick<
  PublicApi<PipelineRepository>,
  | 'findCards'
  | 'findCardsWithAnswers'
  | 'findFormFields'
  | 'findRatingSummaries'
  | 'findMissedMustHaveIds'
  | 'findMatchScores'
> {
  private readonly matchScores: (MatchScoreSummary & {
    companyId: string;
    jobId: string;
    applicationId: string;
  })[] = [];
  /** Per call of `findMatchScores`: its length is the query count for the embedding match. */
  readonly matchScoreReads: { companyId: string; jobId: string }[] = [];

  seedMatchScore(
    applicationId: string,
    row: MatchScoreSummary,
    owner = { companyId: 'company-1', jobId: 'job-1' },
  ): void {
    this.matchScores.push({ ...owner, applicationId, ...row });
  }

  /** Mirrors the SQL: the Job's `application_match_scores` rows, by Application id. */
  async findMatchScores(companyId: string, jobId: string): Promise<Map<string, MatchScoreSummary>> {
    this.matchScoreReads.push({ companyId, jobId });
    return new Map(
      this.matchScores
        .filter((r) => r.companyId === companyId && r.jobId === jobId)
        .map(({ applicationId, status, reason, score }) => [applicationId, { status, reason, score }]),
    );
  }

  private readonly requirementResults: {
    companyId: string;
    jobId: string;
    applicationId: string;
    missedMustHave: boolean;
  }[] = [];
  /** Per call of `findMissedMustHaveIds`: its length is the query count for the marker. */
  readonly markerReads: { companyId: string; jobId: string }[] = [];

  seedResult(applicationId: string, missedMustHave: boolean, owner = { companyId: 'company-1', jobId: 'job-1' }): void {
    this.requirementResults.push({ ...owner, applicationId, missedMustHave });
  }

  /** Mirrors the SQL: the Job's result rows with `missed_must_have`, by Application id. */
  async findMissedMustHaveIds(companyId: string, jobId: string): Promise<Set<string>> {
    this.markerReads.push({ companyId, jobId });
    return new Set(
      this.requirementResults
        .filter((r) => r.companyId === companyId && r.jobId === jobId && r.missedMustHave)
        .map((r) => r.applicationId),
    );
  }

  private readonly applications: StoredApplication[] = [];
  private readonly versions = new Map<
    string,
    { companyId: string; jobId: string; fields: FormFields }
  >();
  /** How many times the Applications' answers were read. */
  answerReads = 0;
  /** The ids asked for, per call of `findFormFields`. */
  readonly versionRequests: string[][] = [];
  private readonly ratings: { companyId: string; applicationId: string; overall: number }[] = [];
  /** The application ids asked for, per call of `findRatingSummaries`: its length is the query count. */
  readonly ratingRequests: string[][] = [];

  seedRating(
    applicationId: string,
    overall: number,
    companyId = 'company-1',
  ): void {
    this.ratings.push({ companyId, applicationId, overall });
  }

  seedVersion(
    id: string,
    fields: FormFields,
    owner: { companyId: string; jobId: string } = {
      companyId: 'company-1',
      jobId: 'job-1',
    },
  ): void {
    this.versions.set(id, { ...owner, fields });
  }

  seedApplication(row: Partial<StoredApplication> & { id: string }): void {
    this.applications.push({
      companyId: 'company-1',
      jobId: 'job-1',
      stageId: 'stage-applied',
      status: 'active',
      submittedAt: new Date('2026-03-01T00:00:00Z'),
      candidate: { name: row.id, email: `${row.id}@example.com`, phone: '+201000000000' },
      formVersionId: 'version-1',
      answers: {},
      flags: [],
      ...row,
    });
  }

  private ofJob(companyId: string, jobId: string): StoredApplication[] {
    return this.applications
      .filter((a) => a.companyId === companyId && a.jobId === jobId)
      .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
  }

  async findCards(companyId: string, jobId: string): Promise<CardRow[]> {
    return this.ofJob(companyId, jobId).map(
      ({ id, stageId, status, submittedAt, candidate, flags }) => ({
        id,
        stageId,
        status,
        submittedAt,
        candidate,
        flags,
      }),
    );
  }

  async findCardsWithAnswers(companyId: string, jobId: string): Promise<CardRowWithAnswers[]> {
    this.answerReads += 1;
    return this.ofJob(companyId, jobId).map(
      ({
        id,
        stageId,
        status,
        submittedAt,
        candidate,
        flags,
        formVersionId,
        answers,
      }) => ({
        id,
        stageId,
        status,
        submittedAt,
        candidate,
        flags,
        formVersionId,
        answers,
      }),
    );
  }

  async findFormFields(
    companyId: string,
    jobId: string,
    versionIds: readonly string[],
  ): Promise<Map<string, FormFields>> {
    this.versionRequests.push([...versionIds]);
    const found = new Map<string, FormFields>();
    for (const id of versionIds) {
      const version = this.versions.get(id);
      if (version?.companyId === companyId && version.jobId === jobId)
        found.set(id, version.fields);
    }
    return found;
  }

  /** Mirrors the SQL: one group per application that has a Rating, `avg` of `overall` and the row count. */
  async findRatingSummaries(
    companyId: string,
    applicationIds: readonly string[],
  ): Promise<Map<string, { count: number; average: number }>> {
    this.ratingRequests.push([...applicationIds]);
    const summaries = new Map<string, { count: number; average: number }>();
    for (const applicationId of applicationIds) {
      const scores = this.ratings
        .filter((r) => r.companyId === companyId && r.applicationId === applicationId)
        .map((r) => r.overall);
      if (scores.length === 0) continue;
      summaries.set(applicationId, {
        count: scores.length,
        average: scores.reduce((a, b) => a + b, 0) / scores.length,
      });
    }
    return summaries;
  }
}

/** Only the read the board needs: the latest published form of a job. */
class InMemoryFormsRepository implements Pick<
  PublicApi<FormsRepository>,
  'findLatestPublished'
> {
  private readonly latest = new Map<string, FormVersion>();

  setLatestPublished(jobId: string, id: string, fields: FormFields): void {
    this.latest.set(jobId, {
      id,
      version: 1,
      fields,
      cvMode: 'off',
      publishedAt: new Date('2026-01-02T00:00:00Z'),
      updatedAt: new Date('2026-01-02T00:00:00Z'),
    });
  }

  async findLatestPublished(jobId: string): Promise<FormVersion | null> {
    return this.latest.get(jobId) ?? null;
  }
}

/** Mirrors JobsService.get: a job is visible only inside its own company, else 404. */
class FakeJobs implements Pick<PublicApi<JobsService>, 'get'> {
  readonly engineer: JobWithStages = {
    id: 'job-1',
    title: 'Engineer',
    slug: 'engineer',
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
        id: 'stage-hired',
        name: 'Hired',
        position: 1,
        kind: 'hired',
        publicLabel: 'closed',
      },
    ],
  };

  async get(membership: Membership, jobSlug: string): Promise<JobWithStages> {
    if (membership.company.id === 'company-1' && jobSlug === this.engineer.slug)
      return this.engineer;
    throw new NotFoundException();
  }
}

function member(companyId: string, role: MemberRole): Membership {
  return {
    userId: `user-${role}`,
    role,
    company: {
      id: companyId,
      name: companyId,
      slug: companyId,
      logoUrl: null,
      logoSource: null,
      brandColor: null,
    },
  };
}

/** Parses a form that must be valid, so the fixture can't drift from the real shape. */
function formOf(questions: unknown[]): FormFields {
  const result = parseFormFields(questions);
  if (!result.ok)
    throw new Error(`Test form is invalid: ${JSON.stringify(result.errors)}`);
  return result.fields;
}

/** Question keys and option ids of the test forms. */
const Q = {
  city: '10000000-0000-4000-8000-000000000001',
  level: '10000000-0000-4000-8000-000000000002',
  onSite: '10000000-0000-4000-8000-000000000003',
  cover: '10000000-0000-4000-8000-000000000004',
  sample: '10000000-0000-4000-8000-000000000005',
} as const;
const JUNIOR = '30000000-0000-4000-8000-000000000001';
const SENIOR = '30000000-0000-4000-8000-000000000002';

const base = { helpText: null, required: false };
const city = {
  ...base,
  key: Q.city,
  type: 'short_text',
  label: 'City',
  config: { maxLength: 100 },
};
const level = (
  labels: { junior: string; senior: string },
  label = 'Level',
) => ({
  ...base,
  key: Q.level,
  type: 'single_select',
  label,
  config: {
    options: [
      { id: JUNIOR, label: labels.junior },
      { id: SENIOR, label: labels.senior },
    ],
  },
});
const onSite = {
  ...base,
  key: Q.onSite,
  type: 'yes_no',
  label: 'On site?',
  config: {},
};
const cover = {
  ...base,
  key: Q.cover,
  type: 'long_text',
  label: 'Cover letter',
  config: { maxLength: 5000 },
};
const sample = {
  ...base,
  key: Q.sample,
  type: 'file',
  label: 'Work sample',
  config: { kinds: ['document'], maxSizeMb: 10, maxDurationSeconds: null },
};

describe('the pipeline board', () => {
  let repository: InMemoryPipelineRepository;
  let forms: InMemoryFormsRepository;
  let jobs: FakeJobs;
  let service: PipelineService;

  /** Publishes `fields` as the job's latest form, under version id `id`. */
  function publish(id: string, fields: FormFields): void {
    repository.seedVersion(id, fields);
    forms.setLatestPublished('job-1', id, fields);
  }

  function highlight(...keys: string[]): void {
    jobs.engineer.highlightedQuestionKeys = keys;
  }

  async function cardsOf(role: MemberRole = 'recruiter') {
    const board = await service.board(member('company-1', role), 'engineer');
    return board.columns.flatMap((column) => column.applications);
  }

  beforeEach(() => {
    repository = new InMemoryPipelineRepository();
    forms = new InMemoryFormsRepository();
    jobs = new FakeJobs();
    service = new PipelineService(
      repository as unknown as PipelineRepository,
      jobs as unknown as JobsService,
      { authorize: async () => {} } as unknown as AuthorizationService,
      {} as StorageService,
      forms as unknown as FormsRepository,
    );
  });

  describe('with no Highlighted questions', () => {
    it('sends an empty list, `highlights: {}` on every card, and does not read answers', async () => {
      publish('version-1', formOf([city]));
      repository.seedApplication({
        id: 'mona',
        answers: { [Q.city]: 'Cairo' } satisfies Answers,
      });

      const board = await service.board(
        member('company-1', 'recruiter'),
        'engineer',
      );

      expect(board.highlightedQuestions).toEqual([]);
      expect(
        board.columns
          .flatMap((c) => c.applications)
          .map((card) => card.highlights),
      ).toEqual([{}]);
      expect(repository.answerReads).toBe(0);
      expect(repository.versionRequests).toEqual([]);
    });
  });

  describe('with Highlighted questions', () => {
    it('gives each card only the Highlighted answers, raw and tagged by type, or null when unanswered', async () => {
      publish(
        'version-1',
        formOf([city, level({ junior: 'Junior', senior: 'Senior' }), onSite]),
      );
      highlight(Q.level, Q.onSite);
      repository.seedApplication({
        id: 'mona',
        answers: { [Q.city]: 'Cairo', [Q.level]: SENIOR, [Q.onSite]: false },
      });
      repository.seedApplication({
        id: 'omar',
        submittedAt: new Date('2026-02-01T00:00:00Z'),
        answers: { [Q.city]: 'Giza' },
      });

      expect(
        (await cardsOf()).map((card) => [card.id, card.highlights]),
      ).toEqual([
        ['mona', { [Q.level]: { type: 'select', labels: ['Senior'] }, [Q.onSite]: { type: 'yes_no', value: false } }],
        ['omar', { [Q.level]: null, [Q.onSite]: null }],
      ]);
    });

    it('resolves an older Application against its own form version, so it keeps its own option labels', async () => {
      repository.seedVersion(
        'version-1',
        formOf([level({ junior: 'Junior', senior: 'Senior' })]),
      );
      publish(
        'version-2',
        formOf([level({ junior: 'Entry level', senior: 'Experienced' })]),
      );
      highlight(Q.level);
      repository.seedApplication({
        id: 'old',
        formVersionId: 'version-1',
        answers: { [Q.level]: SENIOR },
      });
      repository.seedApplication({
        id: 'new',
        formVersionId: 'version-2',
        submittedAt: new Date('2026-04-01T00:00:00Z'),
        answers: { [Q.level]: SENIOR },
      });

      expect(
        (await cardsOf()).map((card) => [card.id, card.highlights[Q.level]]),
      ).toEqual([
        ['new', { type: 'select', labels: ['Experienced'] }],
        ['old', { type: 'select', labels: ['Senior'] }],
      ]);
    });

    it('gives null to an Application whose form version lacks the Question', async () => {
      repository.seedVersion('version-1', formOf([city]));
      publish('version-2', formOf([city, onSite]));
      highlight(Q.onSite);
      repository.seedApplication({
        id: 'old',
        formVersionId: 'version-1',
        answers: { [Q.city]: 'Cairo' },
      });

      expect((await cardsOf()).map((card) => card.highlights)).toEqual([
        { [Q.onSite]: null },
      ]);
    });

    it("gives null where the Application's own version has the key on a Question that cannot be highlighted", async () => {
      repository.seedVersion(
        'version-1',
        formOf([{ ...sample, key: Q.cover }]),
      );
      publish('version-2', formOf([cover]));
      highlight(Q.cover);
      repository.seedApplication({
        id: 'old',
        formVersionId: 'version-1',
        answers: { [Q.cover]: '40000000-0000-4000-8000-000000000001' },
      });

      expect((await cardsOf()).map((card) => card.highlights)).toEqual([
        { [Q.cover]: null },
      ]);
    });

    it('reads each distinct form version once, not once per Application', async () => {
      repository.seedVersion('version-1', formOf([city]));
      publish('version-2', formOf([city]));
      highlight(Q.city);
      repository.seedApplication({ id: 'a', formVersionId: 'version-1' });
      repository.seedApplication({ id: 'b', formVersionId: 'version-2' });
      repository.seedApplication({ id: 'c', formVersionId: 'version-1' });

      await cardsOf();

      expect(repository.versionRequests).toHaveLength(1);
      expect([...repository.versionRequests[0]!].sort()).toEqual([
        'version-1',
        'version-2',
      ]);
    });

    it('leaves a stored key the latest published form no longer has out of the list and every card', async () => {
      repository.seedVersion('version-1', formOf([city, onSite]));
      publish('version-2', formOf([city]));
      highlight(Q.city, Q.onSite);
      repository.seedApplication({
        id: 'old',
        formVersionId: 'version-1',
        answers: { [Q.city]: 'Cairo', [Q.onSite]: true },
      });

      const board = await service.board(
        member('company-1', 'recruiter'),
        'engineer',
      );

      expect(board.highlightedQuestions).toEqual([
        { key: Q.city, label: 'City', kind: 'text' },
      ]);
      expect(
        board.columns
          .flatMap((c) => c.applications)
          .map((card) => card.highlights),
      ).toEqual([{ [Q.city]: { type: 'text', value: 'Cairo' } }]);
    });

    it('leaves out a stored key that the latest published form has on a Question that cannot be highlighted', async () => {
      publish('version-1', formOf([city, sample]));
      highlight(Q.city, Q.sample);
      repository.seedApplication({
        id: 'mona',
        answers: { [Q.city]: 'Cairo' },
      });

      const board = await service.board(
        member('company-1', 'recruiter'),
        'engineer',
      );

      expect(
        board.highlightedQuestions.map((question) => question.key),
      ).toEqual([Q.city]);
      expect(
        board.columns
          .flatMap((c) => c.applications)
          .map((card) => card.highlights),
      ).toEqual([{ [Q.city]: { type: 'text', value: 'Cairo' } }]);
    });

    it('does not read answers when every stored key is stale', async () => {
      publish('version-2', formOf([city]));
      highlight(Q.onSite);
      repository.seedApplication({
        id: 'mona',
        answers: { [Q.city]: 'Cairo' },
      });

      const board = await service.board(
        member('company-1', 'recruiter'),
        'engineer',
      );

      expect(board.highlightedQuestions).toEqual([]);
      expect(
        board.columns
          .flatMap((c) => c.applications)
          .map((card) => card.highlights),
      ).toEqual([{}]);
      expect(repository.answerReads).toBe(0);
    });

    it('lists the Highlighted questions in form order with the latest text, whatever order they were stored in', async () => {
      repository.seedVersion(
        'version-1',
        formOf([city, level({ junior: 'Junior', senior: 'Senior' }), onSite]),
      );
      publish(
        'version-2',
        formOf([
          onSite,
          city,
          level({ junior: 'Junior', senior: 'Senior' }, 'Seniority'),
        ]),
      );
      highlight(Q.level, Q.city, Q.onSite);

      const board = await service.board(
        member('company-1', 'recruiter'),
        'engineer',
      );

      expect(board.highlightedQuestions).toEqual([
        { key: Q.onSite, label: 'On site?', kind: 'yes_no' },
        { key: Q.city, label: 'City', kind: 'text' },
        { key: Q.level, label: 'Seniority', kind: 'select' },
      ]);
    });

    it('does not read a form version of another job or company, so the answer reads as null', async () => {
      publish('version-1', formOf([city]));
      repository.seedVersion('other-job-version', formOf([city]), {
        companyId: 'company-1',
        jobId: 'job-2',
      });
      repository.seedVersion('other-company-version', formOf([city]), {
        companyId: 'company-2',
        jobId: 'job-1',
      });
      highlight(Q.city);
      repository.seedApplication({
        id: 'other-job',
        formVersionId: 'other-job-version',
        answers: { [Q.city]: 'Cairo' },
      });
      repository.seedApplication({
        id: 'other-company',
        formVersionId: 'other-company-version',
        submittedAt: new Date('2026-02-01T00:00:00Z'),
        answers: { [Q.city]: 'Giza' },
      });

      expect(
        (await cardsOf()).map((card) => [card.id, card.highlights]),
      ).toEqual([
        ['other-job', { [Q.city]: null }],
        ['other-company', { [Q.city]: null }],
      ]);
    });

    it("keeps an Application's answer in the type its own version had, while the column takes the latest form's kind", async () => {
      repository.seedVersion('version-1', formOf([city]));
      publish(
        'version-2',
        formOf([{ ...city, type: 'number', config: { min: null, max: null, integerOnly: false } }]),
      );
      highlight(Q.city);
      repository.seedApplication({
        id: 'old',
        formVersionId: 'version-1',
        answers: { [Q.city]: 'Cairo' },
      });
      repository.seedApplication({
        id: 'new',
        formVersionId: 'version-2',
        submittedAt: new Date('2026-04-01T00:00:00Z'),
        answers: { [Q.city]: 7 },
      });

      const board = await service.board(member('company-1', 'recruiter'), 'engineer');

      expect(board.highlightedQuestions).toEqual([{ key: Q.city, label: 'City', kind: 'number' }]);
      expect(
        board.columns.flatMap((c) => c.applications).map((card) => [card.id, card.highlights[Q.city]]),
      ).toEqual([
        ['new', { type: 'number', value: 7 }],
        ['old', { type: 'text', value: 'Cairo' }],
      ]);
    });

    it('cuts long text at 200 characters', async () => {
      publish('version-1', formOf([cover]));
      highlight(Q.cover);
      repository.seedApplication({
        id: 'mona',
        answers: { [Q.cover]: 'a'.repeat(250) },
      });

      const [card] = await cardsOf();

      expect(card!.highlights[Q.cover]).toEqual({ type: 'text', value: `${'a'.repeat(200)}…` });
    });
  });

  describe('the flags on each card', () => {
    const flag = {
      ruleId: 'rule-1',
      questionKey: 'q-1',
      questionLabel: 'Years of experience',
      reason: 'Years of experience was 2, minimum 5',
    };

    it('carries the stored flags, and [] for an Application with none', async () => {
      repository.seedApplication({ id: 'mona', flags: [flag] });
      repository.seedApplication({ id: 'omar' });

      const cards = await cardsOf();

      expect(cards.find((c) => c.id === 'mona')?.flags).toEqual([flag]);
      expect(cards.find((c) => c.id === 'omar')?.flags).toEqual([]);
    });

    it('carries them with Highlighted questions too, and to an interviewer', async () => {
      publish('version-1', formOf([city]));
      highlight(Q.city);
      repository.seedApplication({ id: 'mona', flags: [flag] });

      const cards = await cardsOf('interviewer');

      expect(cards[0]?.flags).toEqual([flag]);
    });
  });

  describe('the missed must-have marker on each card', () => {
    it('is true only for an Application whose stored result missed a must-have', async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedApplication({ id: 'omar' });
      repository.seedApplication({ id: 'lina' });
      repository.seedResult('mona', true);
      repository.seedResult('omar', false); // checked, only a nice-to-have missed (or nothing)
      // lina has no result row: unreadable, failed or missing CV, or never checked

      const cards = await cardsOf();

      expect(cards.toSorted((a, b) => a.id.localeCompare(b.id)).map((c) => [c.id, c.missedMustHave])).toEqual([
        ['lina', false],
        ['mona', true],
        ['omar', false],
      ]);
    });

    it('costs one query for the whole board, with or without Highlighted questions', async () => {
      publish('version-1', formOf([city]));
      for (const id of ['a', 'b', 'c']) repository.seedApplication({ id });
      await cardsOf();
      highlight(Q.city);
      await cardsOf();

      expect(repository.markerReads).toHaveLength(2);
    });

    it('ignores a result of another company or Job, and reaches an interviewer', async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedResult('mona', true, { companyId: 'company-2', jobId: 'job-1' });
      repository.seedResult('mona', true, { companyId: 'company-1', jobId: 'job-9' });
      expect((await cardsOf('interviewer'))[0]?.missedMustHave).toBe(false);

      repository.seedResult('mona', true);
      expect((await cardsOf('interviewer'))[0]?.missedMustHave).toBe(true);
    });

    it('reads nothing for a Job with no Applications', async () => {
      await cardsOf();

      expect(repository.markerReads).toEqual([]);
    });
  });

  describe('the embedding match on each card', () => {
    it('carries the overall number and a state: scored, scoring, or not scored with its reason', async () => {
      for (const id of ['scored', 'pending', 'unreadable', 'failed', 'changed']) repository.seedApplication({ id });
      repository.seedMatchScore('scored', { status: 'scored', reason: null, score: 0.61 });
      repository.seedMatchScore('pending', { status: 'pending', reason: null, score: null });
      repository.seedMatchScore('unreadable', { status: 'not_scored', reason: 'cv_unreadable', score: null });
      repository.seedMatchScore('failed', { status: 'not_scored', reason: 'embedder_failed', score: null });
      repository.seedMatchScore('changed', { status: 'not_scored', reason: 'model_changed', score: null });

      const cards = await cardsOf();

      expect(Object.fromEntries(cards.map((c) => [c.id, [c.matchScore, c.matchState]]))).toEqual({
        scored: [0.61, { status: 'scored' }],
        pending: [null, { status: 'scoring' }],
        unreadable: [null, { status: 'not_scored', reason: 'cv_unreadable' }],
        failed: [null, { status: 'not_scored', reason: 'embedder_failed' }],
        changed: [null, { status: 'not_scored', reason: 'model_changed' }],
      });
    });

    it('reads as no score and no state for an Application with no row', async () => {
      repository.seedApplication({ id: 'mona' });

      const [card] = await cardsOf();

      expect(card?.matchScore).toBeNull();
      expect(card?.matchState).toBeNull();
    });

    it('carries nothing of the match but the overall number and the state', async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedMatchScore('mona', { status: 'scored', reason: null, score: 0.7 });

      const [card] = await cardsOf();

      expect(Object.keys(card ?? {}).filter((key) => /match|score|band|vector|chunk/i.test(key)).sort()).toEqual([
        'matchScore',
        'matchState',
      ]);
    });

    it('costs one query for the whole board, with or without Highlighted questions', async () => {
      publish('version-1', formOf([city]));
      for (const id of ['a', 'b', 'c']) repository.seedApplication({ id });
      await cardsOf();
      highlight(Q.city);
      await cardsOf();

      expect(repository.matchScoreReads).toEqual([
        { companyId: 'company-1', jobId: 'job-1' },
        { companyId: 'company-1', jobId: 'job-1' },
      ]);
    });

    it('reads nothing for a Job with no Applications', async () => {
      await cardsOf();

      expect(repository.matchScoreReads).toEqual([]);
    });

    it('ignores a row of another company or Job, and reaches an interviewer', async () => {
      repository.seedApplication({ id: 'mona' });
      const scored = { status: 'scored', reason: null, score: 0.9 } as const;
      repository.seedMatchScore('mona', scored, { companyId: 'company-2', jobId: 'job-1' });
      repository.seedMatchScore('mona', scored, { companyId: 'company-1', jobId: 'job-9' });
      expect((await cardsOf('interviewer'))[0]?.matchState).toBeNull();

      repository.seedMatchScore('mona', scored);
      expect((await cardsOf('interviewer'))[0]?.matchScore).toBe(0.9);
    });
  });

  describe('the Average rating on each card', () => {
    it('gives every card the plain mean of its overall Ratings and how many there are, unrounded', async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedApplication({ id: 'omar' });
      repository.seedRating('mona', 5);
      repository.seedRating('mona', 4);
      repository.seedRating('mona', 4);
      repository.seedRating('omar', 3);

      const cards = await cardsOf();

      expect(cards.find((c) => c.id === 'mona')?.rating).toEqual({
        average: 13 / 3,
        count: 3,
      });
      expect(cards.find((c) => c.id === 'omar')?.rating).toEqual({
        average: 3,
        count: 1,
      });
    });

    it('gives a card with no Ratings `{ average: null, count: 0 }`', async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedApplication({ id: 'omar' });
      repository.seedRating('mona', 2);

      const cards = await cardsOf();

      expect(cards.find((c) => c.id === 'omar')?.rating).toEqual({
        average: null,
        count: 0,
      });
    });

    it('reads every Rating of the board in one query, however many cards there are', async () => {
      for (const id of ['a', 'b', 'c', 'd', 'e']) {
        repository.seedApplication({ id });
        repository.seedRating(id, 4);
      }

      await cardsOf();

      expect(repository.ratingRequests).toHaveLength(1);
      expect([...(repository.ratingRequests[0] ?? [])].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('still runs the one query when no card has a Rating, and none when the Job has no Applications', async () => {
      repository.seedApplication({ id: 'mona' });
      await cardsOf();
      expect(repository.ratingRequests).toHaveLength(1);

      repository.ratingRequests.length = 0;
      const empty = new InMemoryPipelineRepository();
      const emptyService = new PipelineService(
        empty as unknown as PipelineRepository,
        jobs as unknown as JobsService,
        { authorize: async () => {} } as unknown as AuthorizationService,
        {} as StorageService,
        forms as unknown as FormsRepository,
      );
      await emptyService.board(member('company-1', 'recruiter'), 'engineer');
      expect(empty.ratingRequests).toHaveLength(0);
    });

    it('is the same with Highlighted questions, still one Rating query', async () => {
      publish('version-1', formOf([city]));
      highlight(Q.city);
      repository.seedApplication({ id: 'mona', answers: { [Q.city]: 'Cairo' } });
      repository.seedRating('mona', 5);

      const [card] = await cardsOf();

      expect(card?.rating).toEqual({ average: 5, count: 1 });
      expect(card?.highlights).toEqual({ [Q.city]: { type: 'text', value: 'Cairo' } });
      expect(repository.ratingRequests).toHaveLength(1);
    });

    it("ignores another company's Ratings", async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedRating('mona', 1, 'company-2');

      const [card] = await cardsOf();

      expect(card?.rating).toEqual({ average: null, count: 0 });
    });

    it('lets an interviewer read the Average rating', async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedRating('mona', 4);

      const [card] = await cardsOf('interviewer');

      expect(card?.rating).toEqual({ average: 4, count: 1 });
    });
  });

  describe('access', () => {
    it("answers 404 for another company's job", async () => {
      publish('version-1', formOf([city]));
      highlight(Q.city);

      await expect(
        service.board(member('company-2', 'owner'), 'engineer'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.answerReads).toBe(0);
    });

    it("lists no other company's Applications, with or without Highlighted questions", async () => {
      publish('version-1', formOf([city]));
      repository.seedApplication({
        id: 'mine',
        answers: { [Q.city]: 'Cairo' },
      });
      repository.seedApplication({
        id: 'theirs',
        companyId: 'company-2',
        answers: { [Q.city]: 'Giza' },
      });

      expect((await cardsOf()).map((card) => card.id)).toEqual(['mine']);

      highlight(Q.city);
      expect((await cardsOf()).map((card) => card.id)).toEqual(['mine']);
    });

    it('lets an interviewer read the board with its Highlighted answers', async () => {
      publish('version-1', formOf([city]));
      highlight(Q.city);
      repository.seedApplication({
        id: 'mona',
        answers: { [Q.city]: 'Cairo' },
      });

      expect(
        (await cardsOf('interviewer')).map((card) => card.highlights),
      ).toEqual([{ [Q.city]: { type: 'text', value: 'Cairo' } }]);
    });
  });

  describe('the Highlighted question picker’s choices', () => {
    it('gives a Member who can manage Jobs every highlightable Question of the latest published form', async () => {
      publish('version-1', formOf([city, sample, onSite]));

      for (const role of ['owner', 'admin', 'recruiter'] as const) {
        const board = await service.board(member('company-1', role), 'engineer');

        expect(board.highlightQuestionChoices).toEqual([
          { key: Q.city, label: 'City', kind: 'text' },
          { key: Q.onSite, label: 'On site?', kind: 'yes_no' },
        ]);
      }
    });

    it('gives an interviewer no choices, while the chosen Questions still show', async () => {
      publish('version-1', formOf([city, onSite]));
      highlight(Q.city);

      const board = await service.board(member('company-1', 'interviewer'), 'engineer');

      expect(board.highlightQuestionChoices).toBeNull();
      expect(board.highlightedQuestions).toEqual([{ key: Q.city, label: 'City', kind: 'text' }]);
    });

    it('is null with no published form, and empty when the published form has nothing highlightable', async () => {
      const unpublished = await service.board(member('company-1', 'recruiter'), 'engineer');
      expect(unpublished.highlightQuestionChoices).toBeNull();

      publish('version-1', formOf([sample]));
      const published = await service.board(member('company-1', 'recruiter'), 'engineer');
      expect(published.highlightQuestionChoices).toEqual([]);
    });
  });
});
