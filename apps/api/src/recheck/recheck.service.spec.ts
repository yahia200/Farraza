import { NotFoundException } from '@nestjs/common';
import { AuthorizationError, AuthorizationModule, AuthorizationService } from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import {
  missedMustHave,
  type MatchedCounts,
  type RecheckBatchAnswer,
  type RecheckBatchInput,
  type Requirement,
  type RequirementMatches,
} from '@repo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemberRole, Membership } from '../companies/company.js';
import type { JobWithStages } from '../jobs/job.js';
import { JobPolicy } from '../jobs/job.policy.js';
import type { JobsService } from '../jobs/jobs.service.js';
import type { User } from '../users/user.js';
import type { EmbeddingMatchService } from '../embedding-match/embedding-match.service.js';
import type { ScoreOptions, ScoreOutcome, ScoreTarget } from '../embedding-match/embedding-match.js';
import type { RecheckRepository } from './recheck.repository.js';
import { PENDING_STALE_MINUTES } from './recheck.constants.js';
import { RecheckService } from './recheck.service.js';

// Same pattern as jobs.service.spec.ts: the real service and real JobPolicy, with the repository
// replaced by an in-memory fake. `runToTheEnd` stands in for the open page, which sends each answer
// back as the next request. The SQL in RecheckRepository is covered by the end-to-end tests.

type PublicApi<T> = { [K in keyof T]: T[K] };

interface FakeApplication {
  id: string;
  jobId: string;
  status: 'active' | 'rejected' | 'hired' | 'withdrawn';
  cv: 'readable' | 'unreadable' | 'failed' | null;
  text: string;
  /** False when the CV `files` row is still `pending` (no finished upload). */
  cvUploaded: boolean;
  /** Without the counts: a row from before they were stored. */
  result: ({ version: number; missedMustHave: boolean; results: RequirementMatches } & Partial<MatchedCounts>) | null;
  /** The Layer 3 row (`application_match_scores`), or null when the Application has none. */
  score: {
    version: number;
    status: 'pending' | 'scored' | 'not_scored';
    reason?: 'cv_unreadable' | 'embedder_failed' | 'model_changed';
    /** How long a `pending` row has been waiting, in minutes; absent means just written. */
    ageMinutes?: number;
  } | null;
}

class InMemoryRecheckRepository implements PublicApi<RecheckRepository> {
  readonly applications: FakeApplication[] = [];
  private readonly versions = new Map<string, { version: number; requirements: Requirement[] }[]>();
  private afterSave: ((saves: number) => void) | null = null;
  /** How many keyword results were written. */
  saves = 0;

  seedVersion(jobId: string, requirements: Requirement[]): number {
    const list = this.versions.get(jobId) ?? [];
    const version = list.length + 1;
    list.push({ version, requirements });
    this.versions.set(jobId, list);
    return version;
  }

  seedApplication(input: Partial<FakeApplication> & { id: string; jobId: string }): void {
    this.applications.push({ status: 'active', cv: 'readable', text: '', cvUploaded: true, result: null, score: null, ...input });
  }

  /** Test setup: run `hook` after every save, as another request could during a batch. */
  afterEachSave(hook: (saves: number) => void): void {
    this.afterSave = hook;
  }

  resultOf(id: string) {
    return this.applications.find((a) => a.id === id)?.result ?? null;
  }

  /** How many times a Requirements list was read (the version alone does not count). */
  requirementReads = 0;

  async findCurrentVersion(_companyId: string, jobId: string) {
    const list = this.versions.get(jobId) ?? [];
    return list[list.length - 1]?.version ?? null;
  }

  async findCurrentRequirements(_companyId: string, jobId: string) {
    this.requirementReads += 1;
    return this.latestVersion(jobId);
  }

  /** What a Job payload carries: not counted in `requirementReads`, which is the service's own. */
  latestVersion(jobId: string) {
    const list = this.versions.get(jobId) ?? [];
    const latest = list[list.length - 1];
    return latest ? structuredClone(latest) : null;
  }

  private needing(jobId: string, version: number) {
    return this.applications
      .filter(
        (a) =>
          a.jobId === jobId &&
          a.status !== 'rejected' &&
          a.cv === 'readable' &&
          a.cvUploaded &&
          (a.result === null || a.result.version < version),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async countNeeding(_companyId: string, jobId: string, version: number, after: string | null = null) {
    return version > 0 ? this.needing(jobId, version).filter(({ id }) => after === null || id > after).length : 0;
  }

  async findNeeding(
    _companyId: string,
    jobId: string,
    version: number,
    limit: number,
    after: string | null = null,
  ) {
    if (version <= 0) return [];
    return this.needing(jobId, version)
      .filter((a) => after === null || a.id > after)
      .slice(0, limit)
      .map((a) => ({ applicationId: a.id, text: a.text }));
  }

  /** What the Layer 3 stage works on: no score row, one behind, still pending, or the embedder failed. */
  private needsScore(a: FakeApplication, version: number) {
    return (
      a.score === null ||
      a.score.version < version ||
      (a.score.status === 'pending' && (a.score.ageMinutes ?? 0) >= PENDING_STALE_MINUTES) ||
      (a.score.status === 'not_scored' && a.score.reason === 'embedder_failed')
    );
  }

  private needingEither(jobId: string, version: number) {
    return this.applications
      .filter(
        (a) =>
          a.jobId === jobId &&
          a.status !== 'rejected' &&
          a.cv === 'readable' &&
          a.cvUploaded &&
          (a.result === null || a.result.version < version || this.needsScore(a, version)),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async countNeedingWithScores(_companyId: string, jobId: string, version: number, after: string | null = null) {
    return version > 0 ? this.needingEither(jobId, version).filter(({ id }) => after === null || id > after).length : 0;
  }

  async findNeedingWithScores(
    _companyId: string,
    jobId: string,
    version: number,
    limit: number,
    after: string | null = null,
  ) {
    if (version <= 0) return [];
    return this.needingEither(jobId, version)
      .filter((a) => after === null || a.id > after)
      .slice(0, limit)
      .map((a) => ({
        applicationId: a.id,
        text: a.text,
        needsKeywords: a.result === null || a.result.version < version,
        needsScore: this.needsScore(a, version),
        cvCreatedAt: new Date(0),
      }));
  }

  async saveResult(input: {
    companyId: string;
    jobId: string;
    applicationId: string;
    version: number;
    results: RequirementMatches;
    missedMustHave: boolean;
    mustHavesMatched: number;
    niceToHavesMatched: number;
  }) {
    const app = this.applications.find((a) => a.id === input.applicationId)!;
    // As the real write: a result of a newer version stays.
    if (app.result && app.result.version > input.version) return;
    app.result = {
      version: input.version,
      results: input.results,
      missedMustHave: input.missedMustHave,
      mustHavesMatched: input.mustHavesMatched,
      niceToHavesMatched: input.niceToHavesMatched,
    };
    this.saves += 1;
    this.afterSave?.(this.saves);
  }
}

/** The limit of the spec ("Re-check"): no new Application is started after about 2 seconds. */
const BATCH_MS = 2_000;

/**
 * Stands in for `EmbeddingMatchService`: `score` writes the score row the real service would
 * (`scored` when the embedder is up, `not_scored / embedder_failed` when it is down or paused) so
 * the Application leaves, or stays in, the Re-check selection as it would in the database.
 */
class FakeEmbeddingMatch implements Pick<EmbeddingMatchService, 'enabled' | 'paused' | 'score'> {
  /** Layer 3 is off unless a spec turns it on: the older specs describe Re-check as it was. */
  enabled = false;
  embedderUp = true;
  /** How long one scoring takes, on the fake clock. */
  takesMs = 0;
  paused = false;
  /** Test setup: the embedder refuses the n-th call (1-based) because its daily limit is used up. */
  pauseOnCall: number | null = null;
  readonly scored: string[] = [];
  /** What each `score` call was handed. */
  readonly given: ScoreOptions[] = [];
  /** Test setup: throw on the n-th call (1-based), as a lost database connection would. */
  throwOnCall: number | null = null;
  private calls = 0;

  constructor(private readonly repo: InMemoryRecheckRepository) {}

  async score(target: ScoreTarget, options: ScoreOptions = {}): Promise<ScoreOutcome> {
    this.given.push(options);
    this.calls += 1;
    vi.advanceTimersByTime(this.takesMs);
    if (this.throwOnCall === this.calls) throw new Error('killed');
    if (this.pauseOnCall === this.calls) this.paused = true;
    const app = this.repo.applications.find((a) => a.id === target.applicationId)!;
    // As the real service: the run's version when it is given one.
    const version =
      options.run?.requirements.version ??
      (await this.repo.findCurrentVersion(target.companyId, target.jobId))!;
    this.scored.push(target.applicationId);
    // As the real write: a row of a newer version stays, and a score of this one when the embedder failed.
    const stays = app.score && app.score.version > version;
    if (!this.embedderUp || this.paused) {
      const scoredAlready = app.score?.status === 'scored' && app.score.version === version;
      if (!stays && !scoredAlready) app.score = { version, status: 'not_scored', reason: 'embedder_failed' };
      return { outcome: 'not_scored', reason: 'embedder_failed' };
    }
    if (!stays) app.score = { version, status: 'scored' };
    return { outcome: 'scored', overall: 0.5 };
  }
}

const company = { id: 'company-1', name: 'Acme', slug: 'acme', logoUrl: null, logoSource: null, brandColor: null };
const otherCompany = { ...company, id: 'company-2', slug: 'other' };
const user: User = { id: 'user-1', email: 'a@acme.test', emailVerified: true, name: 'Ada' };
const membershipWithRole = (role: MemberRole, c = company): Membership => ({
  userId: user.id,
  role,
  company: c,
});

const req = (id: string, tier: Requirement['tier'], keywords: string[]): Requirement => ({
  id,
  text: id,
  tier,
  keywords,
});

const FIRST: RecheckBatchInput = { after: null, version: null };

describe('RecheckService', () => {
  let repo: InMemoryRecheckRepository;
  let embeddingMatch: FakeEmbeddingMatch;
  let service: RecheckService;
  /** How long reading the Job takes, on the fake clock. */
  let jobReadMs: number;
  const job = { id: 'job-1', slug: 'backend' } as JobWithStages;
  const slug = job.slug;
  const owner = membershipWithRole('owner');
  const go = req('go', 'must_have', ['go']);
  const rust = req('rust', 'must_have', ['rust']);

  const batch = (input = FIRST) => service.batch(user, owner, slug, input);

  /** Sends batches as the open page does, until one says that the run is done. Returns every answer. */
  async function runToTheEnd(from = FIRST): Promise<RecheckBatchAnswer[]> {
    const answers: RecheckBatchAnswer[] = [];
    let next = from;
    for (;;) {
      const answer = await batch(next);
      answers.push(answer);
      if (answer.done) return answers;
      if (answers.length > 50) throw new Error('the run does not end');
      next = { after: answer.after, version: answer.version };
    }
  }

  const seedMany = (ids: string[], rest: Partial<FakeApplication> = {}) => {
    for (const id of ids) repo.seedApplication({ id, jobId: job.id, text: 'Go and Rust', ...rest });
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    jobReadMs = 0;
    repo = new InMemoryRecheckRepository();
    embeddingMatch = new FakeEmbeddingMatch(repo);
    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      providers: [JobPolicy],
    }).compile();

    // Only company-1 owns job-1, as the real JobsService would answer.
    const jobs = {
      getWithRequirements: async (membership: Membership, jobSlug: string) => {
        if (membership.company.id !== company.id || jobSlug !== job.slug) {
          throw new NotFoundException();
        }
        vi.advanceTimersByTime(jobReadMs);
        const current = repo.latestVersion(job.id);
        return {
          ...job,
          requirements: current?.requirements ?? [],
          requirementsVersion: current?.version ?? 0,
        };
      },
    } as unknown as JobsService;

    service = new RecheckService(
      jobs,
      repo as unknown as RecheckRepository,
      moduleRef.get(AuthorizationService),
      embeddingMatch as unknown as EmbeddingMatchService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('count', () => {
    it('is zero for a Job with no Requirements version, whatever its Applications', async () => {
      seedMany(['a1']);

      expect(await service.count(owner, slug)).toEqual({ count: 0, paused: false });
    });

    it('counts only non-rejected Applications with a readable CV and no result or an older one', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      repo.seedApplication({ id: 'new', jobId: job.id });
      repo.seedApplication({ id: 'rejected', jobId: job.id, status: 'rejected' });
      repo.seedApplication({ id: 'unreadable', jobId: job.id, cv: 'unreadable' });
      repo.seedApplication({ id: 'failed', jobId: job.id, cv: 'failed' });
      repo.seedApplication({ id: 'nocv', jobId: job.id, cv: null });
      repo.seedApplication({ id: 'pending', jobId: job.id, cvUploaded: false });
      repo.seedApplication({
        id: 'current',
        jobId: job.id,
        result: { version: v1, missedMustHave: false, results: {} },
      });
      expect(await service.count(owner, slug)).toEqual({ count: 1, paused: false });

      repo.seedVersion(job.id, [req('go', 'must_have', ['golang'])]);
      expect(await service.count(owner, slug)).toEqual({ count: 2, paused: false });
    });

    it('takes the Requirements from the Job it has just read, not from a second read', async () => {
      embeddingMatch.enabled = true;
      repo.seedVersion(job.id, [go]);
      seedMany(['a1']);

      expect(await service.count(owner, slug)).toEqual({ count: 1, paused: false });
      expect(repo.requirementReads).toBe(0);
    });

    it('answers 404 for another tenant', async () => {
      await expect(
        service.count(membershipWithRole('owner', otherCompany), slug),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('who may run a batch', () => {
    it('is refused for an interviewer and answers 404 for another tenant, and does nothing', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1']);

      await expect(
        service.batch(user, membershipWithRole('interviewer'), slug, FIRST),
      ).rejects.toBeInstanceOf(AuthorizationError);
      await expect(
        service.batch(user, membershipWithRole('owner', otherCompany), slug, FIRST),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.resultOf('a1')).toBeNull();
    });
  });

  describe('a run', () => {
    it('writes a result on the current version for each Application that needs one, skipping the rest', async () => {
      const version = repo.seedVersion(job.id, [go]);
      repo.seedApplication({ id: 'a1', jobId: job.id, text: 'I write Go' });
      repo.seedApplication({ id: 'a2', jobId: job.id, text: 'I write Rust' });
      repo.seedApplication({ id: 'rej', jobId: job.id, status: 'rejected', text: 'Go' });
      repo.seedApplication({ id: 'unread', jobId: job.id, cv: 'unreadable', text: 'Go' });

      expect(await batch()).toEqual({ done: true, processed: 2, count: 0, paused: false });

      expect(repo.resultOf('a1')).toMatchObject({ version, missedMustHave: false });
      expect(repo.resultOf('a1')!.results['go']).toEqual({ matched: true, terms: ['go'] });
      expect(repo.resultOf('a2')).toMatchObject({ version, missedMustHave: true });
      expect(repo.resultOf('rej')).toBeNull();
      expect(repo.resultOf('unread')).toBeNull();
      expect(missedMustHave([go], repo.resultOf('a2')!.results)).toBe(true);
    });

    it('reads a keyword-less Requirement as not checked: no marker, no failure', async () => {
      const sentenceOnly = req('postgres', 'must_have', []);
      const version = repo.seedVersion(job.id, [sentenceOnly, go]);
      repo.seedApplication({ id: 'a1', jobId: job.id, text: 'I write Go' });
      repo.seedApplication({ id: 'a2', jobId: job.id, text: 'I write Rust' });

      expect(await batch()).toMatchObject({ done: true, processed: 2, count: 0 });

      expect(repo.resultOf('a1')).toMatchObject({ version, missedMustHave: false });
      expect(repo.resultOf('a1')!.results['postgres']).toEqual({ matched: null, terms: [] });
      // Only the must-have that has keywords can be missed.
      expect(repo.resultOf('a2')).toMatchObject({ version, missedMustHave: true });
    });

    it('writes how many must-haves and nice-to-haves matched, without the keyword-less ones', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      // An Application checked before the counts were stored, and against older Requirements.
      const old = { version: v1, missedMustHave: true, results: {} };
      repo.seedApplication({ id: 'a1', jobId: job.id, text: 'Go, Docker and Kafka', result: old });
      repo.seedApplication({ id: 'a2', jobId: job.id, text: 'Go and Rust' });
      const version = repo.seedVersion(job.id, [
        go,
        rust,
        req('postgres', 'must_have', []),
        req('docker', 'nice_to_have', ['docker']),
        req('kafka', 'nice_to_have', ['kafka']),
        req('teaching', 'nice_to_have', []),
      ]);

      await runToTheEnd();

      expect(repo.resultOf('a1')).toMatchObject({ version, mustHavesMatched: 1, niceToHavesMatched: 2 });
      expect(repo.resultOf('a2')).toMatchObject({ version, mustHavesMatched: 2, niceToHavesMatched: 0 });
    });

    it('never raises the marker for a Job whose only must-have has no keywords', async () => {
      repo.seedVersion(job.id, [req('postgres', 'must_have', [])]);
      repo.seedApplication({ id: 'a1', jobId: job.id, text: 'Anything' });

      await runToTheEnd();

      expect(repo.resultOf('a1')).toMatchObject({ missedMustHave: false });
    });

    it('is done at once for a Job without a version', async () => {
      seedMany(['a1']);

      expect(await batch()).toEqual({ done: true, processed: 0, count: 0, paused: false });
      expect(repo.resultOf('a1')).toBeNull();
    });

    it('gets through more Applications than one read of the database takes', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(Array.from({ length: 75 }, (_, index) => `a${String(index).padStart(2, '0')}`));

      expect(await batch()).toEqual({ done: true, processed: 75, count: 0, paused: false });
      expect(repo.saves).toBe(75);
    });
  });

  describe('batches (with Layer 3 on)', () => {
    beforeEach(() => {
      embeddingMatch.enabled = true;
    });

    it('starts no new Application after 2 seconds, and says where to continue and how many are left', async () => {
      const version = repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2', 'a3', 'a4', 'a5']);
      embeddingMatch.takesMs = 900;

      // 0.9 and 1.8 seconds are within the limit, so a third is started; 2.7 is not.
      expect(await batch()).toEqual({ done: false, processed: 3, after: 'a3', version, left: 2 });
      expect(await batch({ after: 'a3', version })).toEqual({ done: true, processed: 2, count: 0, paused: false });
    });

    it('always does at least one, however slow, and each Application once over the whole run', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2', 'a3']);
      embeddingMatch.takesMs = 5 * BATCH_MS;
      jobReadMs = BATCH_MS; // the time is up before the first one starts

      const answers = await runToTheEnd();

      expect(answers.map((answer) => [answer.done, answer.processed])).toEqual([
        [false, 1],
        [false, 1],
        [true, 1],
      ]);
      expect(embeddingMatch.scored).toEqual(['a1', 'a2', 'a3']);
      expect(repo.saves).toBe(3);
    });

    it('starts over on the new version after an edit between two batches', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2', 'a3']);
      embeddingMatch.takesMs = BATCH_MS;
      expect(await batch()).toMatchObject({ processed: 1, after: 'a1', version: v1 });

      const v2 = repo.seedVersion(job.id, [rust]);
      const answer = await batch({ after: 'a1', version: v1 });

      expect(answer).toEqual({ done: false, processed: 1, after: 'a1', version: v2, left: 2 });
      expect(repo.resultOf('a1')).toMatchObject({ version: v2 });
    });

    it('starts over after an edit during the last batch, instead of ending on the old version', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);
      repo.afterEachSave((saves) => {
        if (saves === 2) repo.seedVersion(job.id, [rust]);
      });

      const answers = await runToTheEnd();

      expect(answers).toEqual([
        { done: false, processed: 2, after: null, version: 2, left: 2 },
        { done: true, processed: 2, count: 0, paused: false },
      ]);
      for (const app of repo.applications) {
        expect(app.result).toMatchObject({ version: 2 });
        expect(Object.keys(app.result!.results)).toEqual(['rust']);
        expect(app.score).toEqual({ version: 2, status: 'scored' });
      }
    });

    it('continues with what is left when a run was cut off and a new one starts', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2', 'a3']);
      embeddingMatch.takesMs = BATCH_MS;
      await batch(); // the page is closed after this one

      expect(await service.count(owner, slug)).toEqual({ count: 2, paused: false });
      await runToTheEnd();

      expect(embeddingMatch.scored).toEqual(['a1', 'a2', 'a3']);
      expect(await service.count(owner, slug)).toEqual({ count: 0, paused: false });
    });

    it('continues with what is left after a batch that failed halfway', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2', 'a3']);
      embeddingMatch.throwOnCall = 2;
      await expect(batch()).rejects.toThrow('killed');

      await runToTheEnd();

      expect(embeddingMatch.scored).toEqual(['a1', 'a2', 'a3']);
    });

    it('ends while the embedder is down, each Application tried once, and scores them once it is back', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);
      embeddingMatch.takesMs = BATCH_MS;
      embeddingMatch.embedderUp = false;

      expect(await runToTheEnd()).toEqual([
        { done: false, processed: 1, after: 'a1', version: 1, left: 1 },
        // Both still need a score, which the button offers again.
        { done: true, processed: 1, count: 2, paused: false },
      ]);
      expect(embeddingMatch.scored).toEqual(['a1', 'a2']);
      // The keyword results were written regardless.
      expect(repo.resultOf('a1')).toMatchObject({ version: 1 });

      embeddingMatch.embedderUp = true;
      expect((await runToTheEnd()).at(-1)).toMatchObject({ done: true, count: 0 });
      expect(repo.applications.map((a) => a.score?.status)).toEqual(['scored', 'scored']);
    });

    it('tries each Application once, even one that is behind again after its turn', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);
      embeddingMatch.takesMs = BATCH_MS;
      // As a submit still on the older version landing after the run wrote its row.
      repo.afterEachSave((saves) => {
        if (saves === 1) repo.applications[0]!.result = null;
      });

      expect((await runToTheEnd()).at(-1)).toEqual({ done: true, processed: 1, count: 1, paused: false });
      expect(embeddingMatch.scored).toEqual(['a1', 'a2']);
    });

    it('leaves what another run wrote on a newer version meanwhile, and does not do it again', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);
      repo.afterEachSave((saves) => {
        if (saves !== 1) return;
        const version = repo.seedVersion(job.id, [rust]);
        const a2 = repo.applications[1]!;
        a2.result = { version, missedMustHave: false, results: {} };
        a2.score = { version, status: 'scored' };
      });

      // a2 was already read as behind, so this run still tries it on version 1.
      expect(await batch()).toEqual({ done: false, processed: 2, after: null, version: 2, left: 1 });
      expect(await batch({ after: null, version: 2 })).toEqual({ done: true, processed: 1, count: 0, paused: false });

      expect(embeddingMatch.scored).toEqual(['a1', 'a2', 'a1']);
      for (const app of repo.applications) {
        expect(app.result).toMatchObject({ version: 2 });
        expect(app.score).toEqual({ version: 2, status: 'scored' });
      }
    });

    it('does not count an Application that another run scored while the embedder failed for this one', async () => {
      const version = repo.seedVersion(job.id, [go]);
      seedMany(['a1']);
      embeddingMatch.embedderUp = false;
      repo.afterEachSave(() => {
        repo.applications[0]!.score = { version, status: 'scored' };
      });

      expect(await batch()).toEqual({ done: true, processed: 1, count: 0, paused: false });
      expect(repo.applications[0]!.score).toEqual({ version, status: 'scored' });
    });

    it('gives the scoring of each Application 5 seconds of its own', async () => {
      const limits: { ms: number; signal: AbortSignal }[] = [];
      vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
        const { signal } = new AbortController();
        limits.push({ ms, signal });
        return signal;
      });
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);

      await batch();

      expect(limits.map(({ ms }) => ms)).toEqual([5_000, 5_000]);
      expect(embeddingMatch.given[0]!.signal).toBe(limits[0]!.signal);
      expect(embeddingMatch.given[1]!.signal).toBe(limits[1]!.signal);
    });

    it('reads the Requirements list only with the Job, and shares one scoring run in a batch', async () => {
      repo.seedVersion(job.id, [go]);
      for (const id of ['a1', 'a2', 'a3']) repo.seedApplication({ id, jobId: job.id, text: `${id} Go` });

      await batch();

      expect(repo.requirementReads).toBe(0);
      expect(new Set(embeddingMatch.given.map((options) => options.run)).size).toBe(1);
      expect(embeddingMatch.given.map((options) => options.cv)).toEqual([
        { status: 'readable', text: 'a1 Go', createdAt: new Date(0) },
        { status: 'readable', text: 'a2 Go', createdAt: new Date(0) },
        { status: 'readable', text: 'a3 Go', createdAt: new Date(0) },
      ]);
    });
  });

  describe('the Layer 3 stage (embedding match)', () => {
    beforeEach(() => {
      embeddingMatch.enabled = true;
    });

    it('counts Applications whose score is missing, behind, abandoned as pending or failed, once each', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      const done = { version: v1, missedMustHave: false, results: {} };
      repo.seedApplication({ id: 'missing', jobId: job.id, result: done });
      // Pending for a minute: longer than a submit can still be scoring it, so nothing else will.
      repo.seedApplication({
        id: 'abandoned',
        jobId: job.id,
        result: done,
        score: { version: v1, status: 'pending', ageMinutes: 1 },
      });
      // Just submitted: its submit is still scoring it, so Re-check leaves it.
      repo.seedApplication({
        id: 'in-flight',
        jobId: job.id,
        result: done,
        score: { version: v1, status: 'pending', ageMinutes: 0 },
      });
      repo.seedApplication({
        id: 'failed',
        jobId: job.id,
        result: done,
        score: { version: v1, status: 'not_scored', reason: 'embedder_failed' },
      });
      // Needs both the keyword result and the score, and still counts as one Application.
      repo.seedApplication({ id: 'both', jobId: job.id });
      // Up to date, or not this stage's to retry: a model change is the re-embed command's.
      repo.seedApplication({ id: 'scored', jobId: job.id, result: done, score: { version: v1, status: 'scored' } });
      repo.seedApplication({
        id: 'model',
        jobId: job.id,
        result: done,
        score: { version: v1, status: 'not_scored', reason: 'model_changed' },
      });
      repo.seedApplication({
        id: 'unreadable-cv',
        jobId: job.id,
        result: done,
        score: { version: v1, status: 'not_scored', reason: 'cv_unreadable' },
      });

      expect(await service.count(owner, slug)).toEqual({ count: 4, paused: false });

      // A new Requirements version puts every readable Application behind, scored or not.
      repo.seedVersion(job.id, [go, rust]);
      expect(await service.count(owner, slug)).toEqual({ count: 8, paused: false });
    });

    it('scores an abandoned pending Application in a run and leaves an in-flight one alone', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      const done = { version: v1, missedMustHave: false, results: {} };
      repo.seedApplication({
        id: 'abandoned',
        jobId: job.id,
        result: done,
        score: { version: v1, status: 'pending', ageMinutes: 1 },
      });
      repo.seedApplication({
        id: 'in-flight',
        jobId: job.id,
        result: done,
        score: { version: v1, status: 'pending', ageMinutes: 0 },
      });

      expect(await batch()).toMatchObject({ done: true, processed: 1 });

      expect(embeddingMatch.scored).toEqual(['abandoned']);
      expect(repo.applications[1]!.score).toMatchObject({ status: 'pending' });
    });

    it('skips rejected Applications, unreadable CVs and unfinished uploads', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      const result = { version: v1, missedMustHave: false, results: {} };
      seedMany(['rejected'], { status: 'rejected', result });
      seedMany(['unreadable'], { cv: 'unreadable', result });
      seedMany(['failed'], { cv: 'failed', result });
      seedMany(['nocv'], { cv: null, result });
      seedMany(['pending-upload'], { cvUploaded: false, result });

      expect(await service.count(owner, slug)).toEqual({ count: 0, paused: false });
    });

    it('is zero when Layer 3 is off, even for Applications with no score', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      seedMany(['a1'], { result: { version: v1, missedMustHave: false, results: {} } });
      embeddingMatch.enabled = false;

      expect(await service.count(owner, slug)).toEqual({ count: 0, paused: false });
      await batch();
      expect(embeddingMatch.scored).toEqual([]);
    });

    it('is zero for a Job whose current Requirements list is empty (nothing to score against)', async () => {
      const v1 = repo.seedVersion(job.id, []);
      seedMany(['a1'], { result: { version: v1, missedMustHave: false, results: {} } });
      // Nor is it paused: a day without a limit would change nothing here.
      embeddingMatch.paused = true;

      expect(await service.count(owner, slug)).toEqual({ count: 0, paused: false });
      expect(await batch()).toEqual({ done: true, processed: 0, count: 0, paused: false });
    });

    it('does the keyword step and the scoring step for an Application, and counts it once', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);

      expect(await batch()).toEqual({ done: true, processed: 2, count: 0, paused: false });

      expect(embeddingMatch.scored).toEqual(['a1', 'a2']);
      expect(repo.resultOf('a1')).toMatchObject({ version: 1 });
      expect(repo.applications[0]!.score).toEqual({ version: 1, status: 'scored' });
    });
  });

  describe('while scoring is paused', () => {
    beforeEach(() => {
      embeddingMatch.enabled = true;
    });

    it('counts and does the keyword checks, and neither counts nor tries a score', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);
      seedMany(['score-only'], { result: { version: v1, missedMustHave: false, results: {} } });
      embeddingMatch.paused = true;

      expect(await service.count(owner, slug)).toEqual({ count: 2, paused: true });
      expect(await batch()).toEqual({ done: true, processed: 2, count: 0, paused: true });

      expect(repo.resultOf('a1')).toMatchObject({ version: v1 });
      expect(embeddingMatch.scored).toEqual([]);
      expect(repo.applications.map(({ score }) => score)).toEqual([null, null, null]);
    });

    it('finishes the keyword checks when the pause starts mid-run, then says so', async () => {
      const v1 = repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);
      seedMany(['a3-score-only'], { result: { version: v1, missedMustHave: false, results: {} } });
      seedMany(['a4']);
      embeddingMatch.pauseOnCall = 2;

      expect(await runToTheEnd()).toEqual([{ done: true, processed: 3, count: 0, paused: true }]);

      expect(embeddingMatch.scored).toEqual(['a1', 'a2']);
      expect(repo.resultOf('a4')).toMatchObject({ version: v1 });
      expect(repo.applications.map(({ score }) => score?.status ?? null)).toEqual(['scored', 'not_scored', null, null]);
    });

    it('scores what was skipped once the pause is over', async () => {
      repo.seedVersion(job.id, [go]);
      seedMany(['a1', 'a2']);
      embeddingMatch.paused = true;
      await runToTheEnd();

      embeddingMatch.paused = false;

      expect(await service.count(owner, slug)).toEqual({ count: 2, paused: false });
      expect(await batch()).toEqual({ done: true, processed: 2, count: 0, paused: false });
      expect(embeddingMatch.scored).toEqual(['a1', 'a2']);
    });
  });
});
