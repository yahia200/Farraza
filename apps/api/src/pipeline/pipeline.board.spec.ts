import { NotFoundException } from '@nestjs/common';
import type { AuthorizationService } from '@nestjs/authorization';
import { parseFormFields, type Answers, type FormFields, type Requirement } from '@repo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MemberRole, Membership } from '../companies/company.js';
import type { FormVersion } from '../forms/form.js';
import type { FormsRepository } from '../forms/forms.repository.js';
import type { JobWithRequirements } from '../jobs/job.js';
import type { JobsService } from '../jobs/jobs.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type {
  ApplicationStatus,
  CardRow,
  CardRowWithAnswers,
  CvState,
  MatchScoreSummary,
  RequirementResultSummary,
} from './pipeline.js';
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
  | 'findRequirementResults'
  | 'findRequirementsOfVersions'
  | 'findMatchScores'
  | 'findCvStates'
> {
  private readonly matchScores: (MatchScoreSummary & {
    companyId: string;
    jobId: string;
    applicationId: string;
  })[] = [];
  /** Per call of `findMatchScores`: its length is the query count for the scores. */
  readonly matchScoreReads: { companyId: string; jobId: string }[] = [];

  seedMatchScore(
    applicationId: string,
    row: Omit<MatchScoreSummary, 'version'> & { version?: number },
    owner = { companyId: 'company-1', jobId: 'job-1' },
  ): void {
    this.matchScores.push({ ...owner, applicationId, version: 1, ...row });
  }

  /** Mirrors the SQL: the Job's `application_match_scores` rows, by Application id. */
  async findMatchScores(companyId: string, jobId: string): Promise<Map<string, MatchScoreSummary>> {
    this.matchScoreReads.push({ companyId, jobId });
    return new Map(
      this.matchScores
        .filter((r) => r.companyId === companyId && r.jobId === jobId)
        .map(({ applicationId, version, status, score }) => [applicationId, { version, status, score }]),
    );
  }

  private readonly requirementResults: (RequirementResultSummary & {
    companyId: string;
    jobId: string;
    applicationId: string;
  })[] = [];
  /** Per call of `findRequirementResults`: its length is the query count for the marker and the counts. */
  readonly resultReads: { companyId: string; jobId: string }[] = [];

  seedResult(
    applicationId: string,
    row: Partial<RequirementResultSummary>,
    owner = { companyId: 'company-1', jobId: 'job-1' },
  ): void {
    this.requirementResults.push({
      ...owner,
      applicationId,
      version: 1,
      missedMustHave: false,
      results: {},
      counts: { mustHavesMatched: 0, niceToHavesMatched: 0 },
      ...row,
    });
  }

  /** Mirrors the SQL: the Job's `application_requirement_results` rows, by Application id. */
  async findRequirementResults(companyId: string, jobId: string): Promise<Map<string, RequirementResultSummary>> {
    this.resultReads.push({ companyId, jobId });
    return new Map(
      this.requirementResults
        .filter((r) => r.companyId === companyId && r.jobId === jobId)
        .map(({ applicationId, version, missedMustHave, results, counts }) => [
          applicationId,
          { version, missedMustHave, results, counts },
        ]),
    );
  }

  private readonly requirementVersions: {
    companyId: string;
    jobId: string;
    version: number;
    requirements: Requirement[];
  }[] = [];
  /** The versions asked for, per call of `findRequirementsOfVersions` that reads: its length is the query count. */
  readonly requirementVersionReads: number[][] = [];

  seedRequirements(version: number, requirements: Requirement[], owner = { companyId: 'company-1', jobId: 'job-1' }): void {
    this.requirementVersions.push({ ...owner, version, requirements });
  }

  /** Mirrors the SQL: these versions of the Job, and no query for none. */
  async findRequirementsOfVersions(
    companyId: string,
    jobId: string,
    versions: readonly number[],
  ): Promise<Map<number, Requirement[]>> {
    if (versions.length === 0) return new Map();
    this.requirementVersionReads.push([...versions]);
    return new Map(
      this.requirementVersions
        .filter((row) => row.companyId === companyId && row.jobId === jobId && versions.includes(row.version))
        .map((row) => [row.version, row.requirements]),
    );
  }

  private readonly cvs: { companyId: string; jobId: string; applicationId: string; state: CvState }[] = [];
  /** Per call of `findCvStates`: its length is the query count for the CV state. */
  readonly cvStateReads: { companyId: string; jobId: string }[] = [];

  seedCv(applicationId: string, state: CvState, owner = { companyId: 'company-1', jobId: 'job-1' }): void {
    this.cvs.push({ ...owner, applicationId, state });
  }

  seedReadableCv(applicationId: string, owner = { companyId: 'company-1', jobId: 'job-1' }): void {
    this.seedCv(applicationId, 'readable', owner);
  }

  /** Mirrors the SQL: the Job's Applications with a CV, each with the state of its CV text. */
  async findCvStates(companyId: string, jobId: string): Promise<Map<string, CvState>> {
    this.cvStateReads.push({ companyId, jobId });
    return new Map(
      this.cvs
        .filter((cv) => cv.companyId === companyId && cv.jobId === jobId)
        .map((cv) => [cv.applicationId, cv.state]),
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

/** Mirrors JobsService.getWithRequirements: a job is visible only inside its own company, else 404. */
class FakeJobs implements Pick<PublicApi<JobsService>, 'getWithRequirements'> {
  readonly engineer: JobWithRequirements = {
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
    // No Requirements were ever saved.
    requirements: [],
    requirementsVersion: 0,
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

  async getWithRequirements(membership: Membership, jobSlug: string): Promise<JobWithRequirements> {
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
      repository.seedResult('mona', { missedMustHave: true });
      repository.seedResult('omar', { missedMustHave: false }); // checked, only a nice-to-have missed (or nothing)
      // lina has no result row: unreadable, failed or missing CV, or never checked

      const cards = await cardsOf();

      expect(cards.toSorted((a, b) => a.id.localeCompare(b.id)).map((c) => [c.id, c.missedMustHave])).toEqual([
        ['lina', false],
        ['mona', true],
        ['omar', false],
      ]);
    });

    describe('names the must-haves', () => {
      const requirement = (id: string, text: string, tier: Requirement['tier'] = 'must_have'): Requirement => ({
        id,
        text,
        tier,
        keywords: [id],
      });
      const hit = { matched: true, terms: ['go'] };
      const miss = { matched: false, terms: [] };
      const missed = async () => Object.fromEntries((await cardsOf()).map((card) => [card.id, card.missedMustHaves]));

      it('that did not match, and nothing for a card without the marker', async () => {
        jobs.engineer.requirements = [
          requirement('go', 'Knows Go'),
          requirement('sql', 'Knows SQL'),
          requirement('aws', 'Knows AWS'),
          requirement('figma', 'Knows Figma', 'nice_to_have'),
        ];
        jobs.engineer.requirementsVersion = 1;
        for (const id of ['mona', 'omar', 'lina']) repository.seedApplication({ id });
        repository.seedResult('mona', { missedMustHave: true, results: { go: hit, sql: miss, aws: miss, figma: miss } });
        repository.seedResult('omar', { results: { go: hit, sql: hit, aws: hit, figma: miss } });

        await expect(missed()).resolves.toEqual({ mona: ['Knows SQL', 'Knows AWS'], omar: [], lina: [] });
        expect(repository.requirementVersionReads).toEqual([]);
      });

      it('in the words of the version each CV was checked against, in one more query', async () => {
        jobs.engineer.requirements = [requirement('go', 'Knows Go well')];
        jobs.engineer.requirementsVersion = 3;
        repository.seedRequirements(1, [requirement('go', 'Knows Go')]);
        repository.seedRequirements(2, [requirement('sql', 'Knows SQL')]);
        repository.seedRequirements(1, [requirement('go', 'Theirs')], { companyId: 'company-2', jobId: 'job-1' });
        for (const [id, version, results] of [
          ['first', 1, { go: miss }],
          ['second', 2, { sql: miss }],
          ['also-first', 1, { go: miss }],
          ['current', 3, { go: miss }],
        ] as const) {
          repository.seedApplication({ id });
          repository.seedResult(id, { version, missedMustHave: true, results });
        }

        await expect(missed()).resolves.toEqual({
          first: ['Knows Go'],
          second: ['Knows SQL'],
          'also-first': ['Knows Go'],
          current: ['Knows Go well'],
        });
        expect(repository.requirementVersionReads.map((versions) => versions.toSorted((a, b) => a - b))).toEqual([[1, 2]]);
      });
    });

    it('costs one query for the whole board, with or without Highlighted questions', async () => {
      publish('version-1', formOf([city]));
      for (const id of ['a', 'b', 'c']) repository.seedApplication({ id });
      await cardsOf();
      highlight(Q.city);
      await cardsOf();

      expect(repository.resultReads).toHaveLength(2);
    });

    it('ignores a result of another company or Job, and reaches an interviewer', async () => {
      repository.seedApplication({ id: 'mona' });
      repository.seedResult('mona', { missedMustHave: true }, { companyId: 'company-2', jobId: 'job-1' });
      repository.seedResult('mona', { missedMustHave: true }, { companyId: 'company-1', jobId: 'job-9' });
      expect((await cardsOf('interviewer'))[0]?.missedMustHave).toBe(false);

      repository.seedResult('mona', { missedMustHave: true });
      expect((await cardsOf('interviewer'))[0]?.missedMustHave).toBe(true);
    });

    it('reads nothing for a Job with no Applications', async () => {
      await cardsOf();

      expect(repository.resultReads).toEqual([]);
    });
  });

  describe('the Match rank', () => {
    const requirement = (id: string, tier: Requirement['tier'], keywords = [id]): Requirement => ({
      id,
      text: `Knows ${id}`,
      tier,
      keywords,
    });
    const threeMustsTwoNices = [
      requirement('go', 'must_have'),
      requirement('sql', 'must_have'),
      requirement('aws', 'must_have'),
      requirement('react', 'nice_to_have'),
      requirement('figma', 'nice_to_have'),
    ];

    /** Saves the Job's current Requirements. */
    function requires(requirements: Requirement[], version = 1): void {
      jobs.engineer.requirements = requirements;
      jobs.engineer.requirementsVersion = version;
    }

    /** An active Application with a readable CV that matched this many must-haves and nice-to-haves. */
    function candidate(
      id: string,
      [mustHavesMatched, niceToHavesMatched]: [number, number],
      score: number | null = null,
      application: Partial<StoredApplication> = {},
    ): void {
      repository.seedApplication({ id, ...application });
      repository.seedReadableCv(id);
      repository.seedResult(id, { counts: { mustHavesMatched, niceToHavesMatched } });
      if (score !== null) repository.seedMatchScore(id, { status: 'scored', score });
    }

    /** Every card's rank number (null for none), by Application id. */
    async function ranks(role?: MemberRole): Promise<Record<string, number | null>> {
      return Object.fromEntries((await cardsOf(role)).map((card) => [card.id, card.matchRank?.rank ?? null]));
    }

    it('puts more must-haves first, whatever the nice-to-haves and the score say, and carries both counts', async () => {
      requires(threeMustsTwoNices);
      candidate('two-musts', [2, 2], 0.9);
      candidate('three-musts', [3, 0], 0.1);

      expect(Object.fromEntries((await cardsOf()).map((card) => [card.id, card.matchRank]))).toEqual({
        'three-musts': { rank: 1, mustHavesMatched: 3, niceToHavesMatched: 0 },
        'two-musts': { rank: 2, mustHavesMatched: 2, niceToHavesMatched: 2 },
      });
    });

    it('puts more nice-to-haves first among equal must-haves, whatever the score says', async () => {
      requires(threeMustsTwoNices);
      candidate('one-nice', [2, 1], 0.9);
      candidate('two-nices', [2, 2], 0.1);

      await expect(ranks()).resolves.toEqual({ 'two-nices': 1, 'one-nice': 2 });
    });

    it('breaks a tie by the higher score, with a missing score after every score', async () => {
      requires(threeMustsTwoNices);
      candidate('no-score', [2, 1]);
      candidate('negative', [2, 1], -0.2);
      candidate('high', [2, 1], 0.7);
      candidate('low', [2, 1], 0.3);
      candidate('fewer-musts', [1, 2], 0.9);

      await expect(ranks()).resolves.toEqual({ high: 1, low: 2, negative: 3, 'no-score': 4, 'fewer-musts': 5 });
    });

    it('gives equal Applications the same rank, and the next one skips', async () => {
      requires(threeMustsTwoNices);
      candidate('first', [3, 0], 0.5);
      candidate('tied-a', [2, 1], 0.5);
      candidate('tied-b', [2, 1], 0.5);
      candidate('fourth', [2, 1], 0.4);
      candidate('unscored-a', [1, 0]);
      candidate('unscored-b', [1, 0]);

      await expect(ranks()).resolves.toEqual({
        first: 1,
        'tied-a': 2,
        'tied-b': 2,
        fourth: 4,
        'unscored-a': 5,
        'unscored-b': 5,
      });
    });

    it('ranks only active Applications, so those below a rejected one move up', async () => {
      requires(threeMustsTwoNices);
      candidate('rejected', [3, 2], 0.9, { status: 'rejected' });
      candidate('hired', [3, 2], 0.9, { status: 'hired', stageId: 'stage-hired' });
      candidate('withdrawn', [3, 2], 0.9, { status: 'withdrawn' });
      candidate('best', [2, 0]);
      candidate('next', [1, 0]);

      await expect(ranks()).resolves.toEqual({ rejected: null, hired: null, withdrawn: null, best: 1, next: 2 });
    });

    it('ranks over the whole Job, not per Stage', async () => {
      requires(threeMustsTwoNices);
      candidate('a', [3, 0], null, { stageId: 'stage-applied' });
      candidate('b', [2, 0], null, { stageId: 'stage-hired' });
      candidate('c', [1, 0], null, { stageId: 'stage-applied' });

      await expect(ranks()).resolves.toEqual({ a: 1, b: 2, c: 3 });
    });

    it('gives no rank without a readable CV, a result, a result of the current Requirements, or its counts', async () => {
      requires(threeMustsTwoNices, 2);
      const counts = { mustHavesMatched: 3, niceToHavesMatched: 2 };
      for (const id of ['unreadable', 'unchecked', 'older', 'not-filled', 'ranked']) {
        repository.seedApplication({ id });
        repository.seedMatchScore(id, { version: 2, status: 'scored', score: 0.9 });
        if (id !== 'unreadable') repository.seedReadableCv(id);
      }
      repository.seedResult('unreadable', { version: 2, counts });
      repository.seedResult('older', { version: 1, counts });
      repository.seedResult('not-filled', { version: 2, counts: null });
      repository.seedResult('ranked', { version: 2, counts: { mustHavesMatched: 0, niceToHavesMatched: 0 } });

      await expect(ranks()).resolves.toEqual({
        unreadable: null,
        unchecked: null,
        older: null,
        'not-filled': null,
        ranked: 1,
      });
    });

    it('treats a score of older Requirements, or none yet, as missing', async () => {
      requires(threeMustsTwoNices, 2);
      for (const id of ['older-score', 'pending', 'failed', 'low']) {
        repository.seedApplication({ id });
        repository.seedReadableCv(id);
        repository.seedResult(id, { version: 2, counts: { mustHavesMatched: 1, niceToHavesMatched: 0 } });
      }
      repository.seedMatchScore('older-score', { version: 1, status: 'scored', score: 0.9 });
      repository.seedMatchScore('pending', { version: 2, status: 'pending', score: null });
      repository.seedMatchScore('failed', { version: 2, status: 'not_scored', score: null });
      repository.seedMatchScore('low', { version: 2, status: 'scored', score: 0.1 });

      await expect(ranks()).resolves.toEqual({ low: 1, 'older-score': 2, pending: 2, failed: 2 });
    });

    it('ranks a Job without keywords by score, and leaves out an Application without one', async () => {
      requires([requirement('go', 'must_have', []), requirement('sql', 'nice_to_have', [])]);
      candidate('low', [0, 0], 0.2);
      candidate('high', [0, 0], 0.6);
      candidate('no-score', [0, 0]);

      const board = await service.board(member('company-1', 'recruiter'), 'engineer');

      expect(board.matchRank).toEqual({ mustHaves: 0, niceToHaves: 0, needsRecheck: false });
      await expect(ranks()).resolves.toEqual({ high: 1, low: 2, 'no-score': null });
    });

    describe('why there is none', () => {
      /** Every card's reason (null for a ranked one), by Application id. */
      const reasons = async (role?: MemberRole) =>
        Object.fromEntries((await cardsOf(role)).map((card) => [card.id, card.notRankedReason]));

      it('names the first reason that applies, and none beside a rank', async () => {
        requires(threeMustsTwoNices, 2);
        const seed = (id: string, cv: CvState, result: Partial<RequirementResultSummary> | null, status: ApplicationStatus = 'active') => {
          repository.seedApplication({ id, status });
          if (cv !== 'none') repository.seedCv(id, cv);
          if (result) repository.seedResult(id, result);
        };
        // A closed Application, whatever else is wrong with it.
        seed('rejected', 'none', null, 'rejected');
        seed('hired', 'unreadable', null, 'hired');
        seed('withdrawn', 'readable', { version: 1 }, 'withdrawn');
        // Then the CV, before the Re-check that could not help it.
        seed('no-cv', 'none', null);
        seed('unreadable', 'unreadable', null);
        seed('failed', 'failed', { version: 1 });
        // Then the Re-check, before counts that it would fill.
        seed('unchecked', 'readable', null);
        seed('older', 'readable', { version: 1, counts: null });
        seed('not-filled', 'readable', { version: 2, counts: null });
        // The Requirements were saved again between the board's reads.
        seed('newer', 'readable', { version: 3 });
        seed('ranked', 'readable', { version: 2 });

        await expect(reasons()).resolves.toEqual({
          rejected: 'rejected',
          hired: 'hired',
          withdrawn: 'withdrawn',
          'no-cv': 'no_cv',
          unreadable: 'cv_unreadable',
          failed: 'cv_unreadable',
          unchecked: 'needs_recheck',
          older: 'needs_recheck',
          'not-filled': 'not_available',
          newer: 'not_available',
          ranked: null,
        });
        await expect(ranks()).resolves.toMatchObject({ ranked: 1, 'not-filled': null, newer: null });
      });

      it('is a missing score only in a Job without keywords', async () => {
        candidate('no-score', [0, 0]);

        requires([requirement('go', 'must_have', [])]);
        await expect(reasons()).resolves.toEqual({ 'no-score': 'not_available' });
        requires(threeMustsTwoNices);
        await expect(reasons()).resolves.toEqual({ 'no-score': null });
      });

      it('is not given when the Job has no current Requirements', async () => {
        repository.seedApplication({ id: 'mona', status: 'rejected' });

        await expect(reasons()).resolves.toEqual({ mona: null });
      });

      it('reaches an interviewer', async () => {
        requires(threeMustsTwoNices);
        repository.seedApplication({ id: 'mona' });

        await expect(reasons('interviewer')).resolves.toEqual({ mona: 'no_cv' });
      });
    });

    describe('what the board says about it', () => {
      const boardRank = async (role: MemberRole = 'recruiter') =>
        (await service.board(member('company-1', role), 'engineer')).matchRank;

      it('carries how many must-haves and nice-to-haves have keywords', async () => {
        requires([...threeMustsTwoNices, requirement('leads', 'must_have', []), requirement('writes', 'nice_to_have', [])]);
        candidate('mona', [1, 1]);

        await expect(boardRank()).resolves.toEqual({ mustHaves: 3, niceToHaves: 2, needsRecheck: false });
      });

      it.each([
        ['has no result', null],
        ['has a result of older Requirements', { version: 1 }],
      ])('needs a Re-check when an active Application with a readable CV %s', async (_, result) => {
        requires(threeMustsTwoNices, 2);
        repository.seedApplication({ id: 'mona' });
        repository.seedReadableCv('mona');
        if (result) repository.seedResult('mona', result);

        expect((await boardRank())?.needsRecheck).toBe(true);
      });

      it('needs none for an Application that is not active, whose CV is not readable, or whose counts are empty', async () => {
        requires(threeMustsTwoNices, 2);
        for (const status of ['rejected', 'hired', 'withdrawn'] as const) {
          repository.seedApplication({ id: status, status });
          repository.seedReadableCv(status);
        }
        repository.seedApplication({ id: 'no-cv' });
        repository.seedApplication({ id: 'not-filled' });
        repository.seedReadableCv('not-filled');
        repository.seedResult('not-filled', { version: 2, counts: null });

        expect((await boardRank())?.needsRecheck).toBe(false);
      });

      it('is null, with no rank on any card, when no Requirements were saved or the current list is empty', async () => {
        for (const version of [0, 1]) {
          requires([], version);
          if (version === 1) candidate('mona', [0, 0], 0.9);
          else repository.seedApplication({ id: 'omar' });

          await expect(boardRank()).resolves.toBeNull();
          expect(Object.values(await ranks()).every((rank) => rank === null)).toBe(true);
        }
        expect(repository.cvStateReads).toEqual([]);
      });
    });

    it('ignores the rows of another company or Job', async () => {
      requires(threeMustsTwoNices);
      candidate('mine', [1, 0], 0.5);
      for (const [id, owner] of [
        ['their-company', { companyId: 'company-2', jobId: 'job-1' }],
        ['their-job', { companyId: 'company-1', jobId: 'job-9' }],
      ] as const) {
        candidate(id, [3, 2], 0.9, owner);
        // Rows that name my Applications under someone else's company or Job.
        repository.seedApplication({ id: `cv-${id}` });
        repository.seedReadableCv(`cv-${id}`, owner);
        repository.seedApplication({ id: `result-${id}` });
        repository.seedReadableCv(`result-${id}`);
        repository.seedResult(`result-${id}`, {}, owner);
        candidate(`score-${id}`, [1, 0]);
        repository.seedMatchScore(`score-${id}`, { status: 'scored', score: 0.9 }, owner);
      }

      await expect(ranks()).resolves.toEqual({
        mine: 1,
        'cv-their-company': null,
        'cv-their-job': null,
        'result-their-company': null,
        'result-their-job': null,
        // Their scores would put these two before mine.
        'score-their-company': 2,
        'score-their-job': 2,
      });
    });

    it('costs the same queries however many cards there are', async () => {
      requires(threeMustsTwoNices);
      for (const id of ['a', 'b', 'c']) candidate(id, [1, 1], 0.5);

      await cardsOf();

      const once = [{ companyId: 'company-1', jobId: 'job-1' }];
      expect(repository.resultReads).toEqual(once);
      expect(repository.matchScoreReads).toEqual(once);
      expect(repository.cvStateReads).toEqual(once);
    });

    it('reads nothing for a Job with no Applications, and still carries the totals', async () => {
      requires(threeMustsTwoNices);

      const board = await service.board(member('company-1', 'recruiter'), 'engineer');

      expect(board.matchRank).toEqual({ mustHaves: 3, niceToHaves: 2, needsRecheck: false });
      expect(repository.resultReads).toEqual([]);
      expect(repository.matchScoreReads).toEqual([]);
      expect(repository.cvStateReads).toEqual([]);
    });

    it('sends no score or scoring state with it', async () => {
      requires(threeMustsTwoNices);
      candidate('mona', [1, 0], 0.7);

      const [card] = await cardsOf();

      expect(Object.keys(card ?? {}).filter((key) => /match|score|band|vector|chunk/i.test(key))).toEqual(['matchRank']);
      expect(card?.matchRank).toEqual({ rank: 1, mustHavesMatched: 1, niceToHavesMatched: 0 });
    });

    it('reaches an interviewer', async () => {
      requires(threeMustsTwoNices);
      candidate('mona', [1, 0]);

      await expect(ranks('interviewer')).resolves.toEqual({ mona: 1 });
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
