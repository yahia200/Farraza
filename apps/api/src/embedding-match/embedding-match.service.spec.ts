import { CHUNKER_VERSION, chunkCvText, type Requirement } from '@repo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  EmbedderError,
  type EmbedKind,
  type EmbedOptions,
  type Embedder,
  type EmbedResult,
} from '../embedding/embedder.js';
import type { CurrentRequirements } from '../jobs/job.js';
import type { CvTextRow, MatchScoreInput, RequirementVector } from './embedding-match.js';
import type { EmbeddingMatchRepository } from './embedding-match.repository.js';
import { EmbeddingMatchService } from './embedding-match.service.js';

// Same pattern as recheck.service.spec.ts: the real service, the repository replaced by an
// in-memory fake that keeps the two database rules the service relies on (UNIQUE keys, and
// insert-or-ignore for Requirement vectors), and a fake Embedder with hand-picked 3-dimensional
// vectors so every expected number below is worked out by hand. The conditions of the writes are
// covered by embedding-match.repository.spec.ts, the real columns by the end-to-end tests.

type PublicApi<T> = { [K in keyof T]: T[K] };

const COMPANY = '11111111-1111-4111-8111-111111111111';
const JOB = '22222222-2222-4222-8222-222222222222';
const OTHER_JOB = '22222222-2222-4222-8222-999999999999';
const POSTGRES = '33333333-3333-4333-8333-333333333331';
const PYTHON = '33333333-3333-4333-8333-333333333332';

const postgres: Requirement = { id: POSTGRES, text: 'Experience with PostgreSQL', tier: 'must_have', keywords: [] };
const python: Requirement = { id: PYTHON, text: 'Experience with Python', tier: 'nice_to_have', keywords: [] };

// A CV needs 100 characters to be readable in the real flow; the fake does not care.
const POSTGRES_CV = 'Ten years of postgres administration, replication and tuning. '.repeat(3);
const OTHER_CV = 'Ten years of watercolour painting, portraits and landscapes. '.repeat(3);

interface FakeApplication {
  id: string;
  jobId: string;
  cv: CvTextRow | null;
}

class InMemoryEmbeddingMatchRepository implements PublicApi<EmbeddingMatchRepository> {
  readonly applications: FakeApplication[] = [];
  requirementVectors: (RequirementVector & { jobId: string; version: number })[] = [];
  readonly scores = new Map<string, MatchScoreInput>();
  /** Applications whose row is the `pending` one the submit transaction writes. */
  readonly pending = new Set<string>();
  private readonly versions = new Map<string, CurrentRequirements[]>();

  readonly reads = { cvText: 0, requirements: 0, requirementVectors: 0 };

  /** Test setup: what another request does just before the next call of this kind, once. */
  readonly beforeNext = new Map<keyof EmbeddingMatchRepository, () => void>();

  private meanwhile(call: keyof EmbeddingMatchRepository): void {
    const other = this.beforeNext.get(call);
    this.beforeNext.delete(call);
    other?.();
  }

  /** As `JobsRepository.createRequirementVersion`: a new version, and the vectors of the older ones are gone. */
  saveRequirements(jobId: string, requirements: Requirement[]): number {
    const version = this.seedVersion(jobId, requirements);
    this.removeVectorsBefore(jobId, version);
    return version;
  }

  private removeVectorsBefore(jobId: string, version: number): void {
    this.requirementVectors = this.requirementVectors.filter((r) => r.jobId !== jobId || r.version >= version);
  }

  versionsWithVectors(jobId: string): number[] {
    return [...new Set(this.requirementVectors.filter((r) => r.jobId === jobId).map((r) => r.version))];
  }

  seedVersion(jobId: string, requirements: Requirement[]): number {
    const list = this.versions.get(jobId) ?? [];
    const version = list.length + 1;
    list.push({ version, requirements });
    this.versions.set(jobId, list);
    return version;
  }

  seedApplication(id: string, jobId: string, cv: CvTextRow | null): void {
    this.applications.push({ id, jobId, cv });
  }

  /** A CV replaced after it was scored. */
  replaceCv(id: string, cv: CvTextRow): void {
    this.applications.find((a) => a.id === id)!.cv = cv;
  }

  async findCvText(_companyId: string, jobId: string, applicationId: string) {
    this.reads.cvText += 1;
    const found = this.applications.find((a) => a.id === applicationId && a.jobId === jobId);
    return found?.cv ? { ...found.cv } : null;
  }

  async findCurrentRequirements(_companyId: string, jobId: string) {
    this.reads.requirements += 1;
    const list = this.versions.get(jobId) ?? [];
    const latest = list[list.length - 1];
    return latest ? structuredClone(latest) : null;
  }

  async findRequirementVectors(_companyId: string, jobId: string, version: number) {
    this.meanwhile('findRequirementVectors');
    this.reads.requirementVectors += 1;
    return this.requirementVectors
      .filter((r) => r.jobId === jobId && r.version === version)
      .map(({ jobId: _j, version: _v, ...row }) => structuredClone(row));
  }

  /** Insert-or-ignore on UNIQUE (job, version, requirement): a second writer loses silently. */
  async saveRequirementVectors(_companyId: string, jobId: string, version: number, rows: RequirementVector[]) {
    this.meanwhile('saveRequirementVectors');
    for (const row of rows) {
      const exists = this.requirementVectors.some(
        (r) => r.jobId === jobId && r.version === version && r.requirementId === row.requirementId,
      );
      if (!exists) this.requirementVectors.push({ ...structuredClone(row), jobId, version });
    }
  }

  async deleteOutdatedRequirementVectors(_companyId: string, jobId: string, version: number) {
    this.meanwhile('deleteOutdatedRequirementVectors');
    const latest = this.versions.get(jobId)?.length ?? 0;
    if (latest > version) this.removeVectorsBefore(jobId, latest);
  }

  /** One row per Application: a later save replaces the earlier one, unless that one is better. */
  async saveScore(input: MatchScoreInput) {
    const row = this.scores.get(input.applicationId);
    const embedderFailed = input.status === 'not_scored' && input.reason === 'embedder_failed';
    if (row && row.requirementsVersion > input.requirementsVersion) return;
    if (row?.status === 'scored' && row.requirementsVersion === input.requirementsVersion && embedderFailed) return;
    this.pending.delete(input.applicationId);
    this.scores.set(input.applicationId, structuredClone(input));
  }

  /** Deletes the row only while it is `pending`: a scored or not-scored row is never touched. */
  async deletePendingScore(_companyId: string, _jobId: string, applicationId: string) {
    return this.pending.delete(applicationId) ? 1 : 0;
  }

  /** Ends the row only while it is `pending`, keeping the version it was written with. */
  async failPendingScore(companyId: string, jobId: string, applicationId: string) {
    if (!this.pending.delete(applicationId)) return 0;
    this.scores.set(applicationId, {
      status: 'not_scored',
      reason: 'embedder_failed',
      model: null,
      companyId,
      jobId,
      applicationId,
      requirementsVersion: 1,
    });
    return 1;
  }

  scoreOf(applicationId: string) {
    return this.scores.get(applicationId);
  }
}

/**
 * Requirement sentences map to fixed unit vectors; a CV chunk is the "postgres" direction when it
 * mentions postgres and the "painting" direction otherwise. Dot products are therefore known:
 * postgres query . postgres chunk = 0.8, python query . any chunk = 0, python query . painting chunk = 1.
 */
const QUERY_VECTORS: Record<string, number[]> = {
  [postgres.text]: [1, 0, 0],
  [python.text]: [0, 0, 1],
};
const POSTGRES_CHUNK = [0.8, 0.6, 0];
const PAINTING_CHUNK = [0, 0, 1];

class FakeEmbedder implements Embedder {
  readonly calls: { texts: string[]; kind: EmbedKind }[] = [];
  /** The signal of each call, in order. */
  readonly signals: (AbortSignal | undefined)[] = [];
  model = 'fake-model';
  pausedUntil: Date | null = null;
  failWith: Error | null = null;
  /** The length the model now produces: 3, or longer (padded with zeros, so no score changes). */
  dimensions = 3;
  /** When set, the vectors come back this long while `dimensions` still says 3. */
  vectorLength: number | null = null;
  /** Lets a spec interleave two concurrent runs. */
  beforeAnswer: (() => Promise<void>) | null = null;

  async embed(texts: string[], kind: EmbedKind, options: EmbedOptions = {}): Promise<EmbedResult> {
    this.calls.push({ texts: [...texts], kind });
    this.signals.push(options.signal);
    await this.beforeAnswer?.();
    if (options.signal?.aborted) throw new EmbedderError('no time left');
    if (this.failWith) throw this.failWith;
    const vectors = texts.map((text) =>
      kind === 'query' ? QUERY_VECTORS[text]! : text.includes('postgres') ? POSTGRES_CHUNK : PAINTING_CHUNK,
    );
    const length = this.vectorLength;
    const padding = Array<number>(this.dimensions - 3).fill(0);
    const resized = vectors.map((v) => (length === null ? [...v, ...padding] : v.slice(0, length)));
    return { vectors: resized, model: this.model, dimensions: this.dimensions };
  }

  callsOfKind(kind: EmbedKind) {
    return this.calls.filter((c) => c.kind === kind);
  }
}

describe('EmbeddingMatchService.score', () => {
  let repository: InMemoryEmbeddingMatchRepository;
  let embedder: FakeEmbedder;
  let service: EmbeddingMatchService;
  const target = (applicationId: string, jobId = JOB) => ({ companyId: COMPANY, jobId, applicationId });

  beforeEach(() => {
    repository = new InMemoryEmbeddingMatchRepository();
    embedder = new FakeEmbedder();
    service = new EmbeddingMatchService(repository as unknown as EmbeddingMatchRepository, embedder);
  });

  it('scores an Application: the Requirement vectors and a score row are stored', async () => {
    const version = repository.seedVersion(JOB, [postgres, python]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });

    const outcome = await service.score(target('a1'));

    // Must-have postgres: best chunk 0.8, weight 1. Nice-to-have python: 0, weight 0.1.
    // Overall = (1 * 0.8 + 0.1 * 0) / 1.1.
    expect(outcome.outcome).toBe('scored');
    const row = repository.scoreOf('a1');
    expect(row).toMatchObject({
      status: 'scored',
      companyId: COMPANY,
      jobId: JOB,
      applicationId: 'a1',
      requirementsVersion: version,
      model: 'fake-model',
    });
    if (row?.status !== 'scored') throw new Error('expected a scored row');
    expect(row.scores[POSTGRES]).toBeCloseTo(0.8, 6);
    expect(row.scores[PYTHON]).toBeCloseTo(0, 6);
    expect(row.overall).toBeCloseTo(0.727273, 5);
    expect(outcome).toEqual({ outcome: 'scored', overall: row.overall });

    // Requirements embed as queries and the CV as documents, one call each.
    expect(embedder.callsOfKind('query')).toEqual([
      { texts: [postgres.text, python.text], kind: 'query' },
    ]);
    expect(embedder.callsOfKind('document')).toHaveLength(1);
    expect(repository.requirementVectors.map((r) => r.requirementId).sort()).toEqual([POSTGRES, PYTHON].sort());
    expect(repository.requirementVectors.every((r) => r.model === 'fake-model' && r.dimensions === 3)).toBe(true);
  });

  it('embeds every chunk of the CV, in one call', async () => {
    repository.seedVersion(JOB, [postgres]);
    // 3,000 characters is many windows of CHUNK_SIZE_CHARS.
    const text = 'postgres '.repeat(334).slice(0, 3000);
    expect(chunkCvText(text).length).toBeGreaterThan(1);
    repository.seedApplication('a1', JOB, { status: 'readable', text });

    await service.score(target('a1'));

    expect(embedder.callsOfKind('document')).toEqual([{ texts: chunkCvText(text), kind: 'document' }]);
  });

  it('saves the chunker version with a score, and a row that ends not scored after it has none', async () => {
    repository.seedVersion(JOB, [postgres]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    await service.score(target('a1'));
    expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored', chunkerVersion: CHUNKER_VERSION });

    repository.replaceCv('a1', { status: 'unreadable', text: '' });
    await service.score(target('a1'));

    expect(repository.scoreOf('a1')).toMatchObject({ status: 'not_scored', reason: 'cv_unreadable' });
    expect(repository.scoreOf('a1')).not.toHaveProperty('chunkerVersion');
  });

  it.each(['unreadable', 'failed'] as const)(
    'ends a %s CV as not scored (CV unreadable) without calling the embedder',
    async (status) => {
      const version = repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status, text: '' });

      const outcome = await service.score(target('a1'));

      expect(outcome).toEqual({ outcome: 'not_scored', reason: 'cv_unreadable' });
      expect(repository.scoreOf('a1')).toEqual({
        status: 'not_scored',
        reason: 'cv_unreadable',
        model: null,
        companyId: COMPANY,
        jobId: JOB,
        applicationId: 'a1',
        requirementsVersion: version,
      });
      expect(embedder.calls).toEqual([]);
    },
  );

  it('ends a failed embed of the CV as not scored (embedder failed), never a low score', async () => {
    repository.seedVersion(JOB, [postgres]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    embedder.failWith = new EmbedderError('the embedding service is unreachable');

    const outcome = await service.score(target('a1'));

    expect(outcome).toEqual({ outcome: 'not_scored', reason: 'embedder_failed' });
    expect(repository.scoreOf('a1')).toMatchObject({ status: 'not_scored', reason: 'embedder_failed', model: null });
  });

  it('ends a vector of the wrong length as not scored (embedder failed)', async () => {
    repository.seedVersion(JOB, [postgres]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    embedder.vectorLength = 2; // the result still claims dimensions: 3

    const outcome = await service.score(target('a1'));

    expect(outcome).toEqual({ outcome: 'not_scored', reason: 'embedder_failed' });
    expect(repository.requirementVectors).toEqual([]);
  });

  it('does not swallow an error that is not the embedder failing', async () => {
    repository.seedVersion(JOB, [postgres]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    embedder.failWith = new TypeError('a bug, not an outage');

    await expect(service.score(target('a1'))).rejects.toThrow('a bug, not an outage');
    expect(repository.scoreOf('a1')).toBeUndefined();
  });

  it('ends as not scored (model changed) when the stored Requirement vectors came from another model', async () => {
    const version = repository.seedVersion(JOB, [postgres, python]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    await service.score(target('a1')); // vectors stored by 'fake-model'
    embedder.model = 'newer-model';
    repository.seedApplication('a2', JOB, { status: 'readable', text: POSTGRES_CV });

    const outcome = await service.score(target('a2'));

    expect(outcome).toEqual({ outcome: 'not_scored', reason: 'model_changed' });
    expect(repository.scoreOf('a2')).toMatchObject({
      status: 'not_scored',
      reason: 'model_changed',
      requirementsVersion: version,
      model: 'newer-model',
    });
    // The stored Requirement vectors are left alone: replacing them is a deliberate re-embed.
    expect(repository.requirementVectors.every((r) => r.model === 'fake-model')).toBe(true);
  });

  it('says whether the embedder is paused, and is never paused without one', () => {
    expect(service.paused).toBe(false);
    embedder.pausedUntil = new Date('2026-12-31T00:00:00Z');
    expect(service.paused).toBe(true);
    const off = new EmbeddingMatchService(repository as unknown as EmbeddingMatchRepository, null);
    expect(off.paused).toBe(false);
  });

  it('writes nothing for a Job with no Requirements, or an empty current list', async () => {
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    expect(await service.score(target('a1'))).toEqual({ outcome: 'no_requirements' });

    repository.seedVersion(JOB, []);
    expect(await service.score(target('a1'))).toEqual({ outcome: 'no_requirements' });

    expect(repository.scoreOf('a1')).toBeUndefined();
    expect(repository.requirementVectors).toEqual([]);
    expect(embedder.calls).toEqual([]);
  });

  it('clears the pending row when the Job has no Requirements, or an empty current list', async () => {
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    repository.pending.add('a1');
    expect(await service.score(target('a1'))).toEqual({ outcome: 'no_requirements' });
    expect(repository.pending.has('a1')).toBe(false);

    // The Requirements were emptied after the submit: a version with an empty list.
    repository.pending.add('a1');
    repository.seedVersion(JOB, []);
    expect(await service.score(target('a1'))).toEqual({ outcome: 'no_requirements' });
    expect(repository.pending.has('a1')).toBe(false);
    expect(repository.scores.size).toBe(0);
  });

  it('leaves a scored or not-scored row alone when the Requirements were emptied', async () => {
    const version = repository.seedVersion(JOB, [postgres]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    repository.seedApplication('a2', JOB, { status: 'unreadable', text: '' });
    await service.score(target('a1'));
    await service.score(target('a2'));
    const before = JSON.stringify([...repository.scores.entries()]);
    expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored', requirementsVersion: version });

    repository.seedVersion(JOB, []);
    expect(await service.score(target('a1'))).toEqual({ outcome: 'no_requirements' });
    expect(await service.score(target('a2'))).toEqual({ outcome: 'no_requirements' });

    expect(JSON.stringify([...repository.scores.entries()])).toBe(before);
  });

  it('writes no row for an Application without a CV', async () => {
    repository.seedVersion(JOB, [postgres]);
    repository.seedApplication('a1', JOB, null);

    expect(await service.score(target('a1'))).toEqual({ outcome: 'no_cv' });

    expect(repository.scores.size).toBe(0);
    expect(embedder.calls).toEqual([]);
  });

  it('does nothing when Layer 3 is off (no embedder configured)', async () => {
    repository.seedVersion(JOB, [postgres]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
    service = new EmbeddingMatchService(repository as unknown as EmbeddingMatchRepository, null);

    expect(await service.score(target('a1'))).toEqual({ outcome: 'disabled' });

    expect(repository.scores.size).toBe(0);
  });

  it('does not find an Application through another Job', async () => {
    repository.seedVersion(OTHER_JOB, [postgres]);
    repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });

    expect(await service.score(target('a1', OTHER_JOB))).toEqual({ outcome: 'no_cv' });
  });

  describe('with a signal', () => {
    it('gives the same one to every embedder call', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      const { signal } = new AbortController();

      await service.score(target('a1'), { signal });

      expect(embedder.calls.map((call) => call.kind)).toEqual(['query', 'document']);
      expect(embedder.signals[0]).toBe(signal);
      expect(embedder.signals[1]).toBe(signal);
    });

    it('ends as not scored (embedder failed) when it fires between two calls', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      const limit = new AbortController();
      embedder.beforeAnswer = async () => {
        if (embedder.calls.length === 2) limit.abort();
      };

      expect(await service.score(target('a1'), { signal: limit.signal })).toEqual({
        outcome: 'not_scored',
        reason: 'embedder_failed',
      });
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'not_scored', reason: 'embedder_failed' });
    });
  });

  describe('when the caller handles an embedder failure itself', () => {
    it('writes nothing, so a pending row stays pending and an earlier score is kept', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      repository.pending.add('a1');
      embedder.failWith = new EmbedderError('down');

      expect(await service.score(target('a1'), { keepRowOnEmbedderFailure: true })).toEqual({
        outcome: 'embedder_failed',
      });

      expect(repository.pending.has('a1')).toBe(true);
      expect(repository.scoreOf('a1')).toBeUndefined();
    });
  });

  describe('failPending', () => {
    it('ends a pending row as not scored (embedder failed)', async () => {
      repository.pending.add('a1');

      await service.failPending(target('a1'));

      expect(repository.scoreOf('a1')).toMatchObject({ status: 'not_scored', reason: 'embedder_failed' });
    });

    it('leaves a score that was written in the meantime alone', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      await service.score(target('a1'));

      await service.failPending(target('a1'));

      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored' });
    });
  });

  describe('Requirement vectors', () => {
    it('are embedded once per Job and version across runs', async () => {
      repository.seedVersion(JOB, [postgres, python]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      repository.seedApplication('a2', JOB, { status: 'readable', text: OTHER_CV });

      await service.score(target('a1'));
      await service.score(target('a2'));

      expect(embedder.callsOfKind('query')).toHaveLength(1);
      expect(repository.requirementVectors).toHaveLength(2);
      expect(repository.scoreOf('a2')).toMatchObject({ status: 'scored' });
    });

    it('do not clash when two runs embed them at the same time', async () => {
      repository.seedVersion(JOB, [postgres, python]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      repository.seedApplication('a2', JOB, { status: 'readable', text: OTHER_CV });
      // Both runs find the Requirement vectors missing before either has stored them.
      embedder.beforeAnswer = () => new Promise((resolve) => setTimeout(resolve, 5));

      const [first, second] = await Promise.all([service.score(target('a1')), service.score(target('a2'))]);

      expect(first.outcome).toBe('scored');
      expect(second.outcome).toBe('scored');
      expect(repository.requirementVectors).toHaveLength(2);
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored' });
      expect(repository.scoreOf('a2')).toMatchObject({ status: 'scored' });
    });

    it('are the ones that another run stored first, when there are any', async () => {
      const version = repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      repository.beforeNext.set('saveRequirementVectors', () =>
        repository.requirementVectors.push({
          jobId: JOB,
          version,
          requirementId: POSTGRES,
          model: 'fake-model',
          dimensions: 3,
          vector: [0, 1, 0],
        }),
      );

      // 0 . 0.8 + 1 . 0.6 + 0 . 0, where this run's own vector would give 0.8.
      expect(await service.score(target('a1'))).toEqual({ outcome: 'scored', overall: 0.6 });
    });

    it('are embedded again for a newer version of the Requirements', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      await service.score(target('a1'));

      const newer = repository.seedVersion(JOB, [postgres, python]);
      await service.score(target('a1'));

      expect(repository.requirementVectors.filter((r) => r.version === newer)).toHaveLength(2);
      expect(repository.requirementVectors).toHaveLength(3);
      expect(repository.scoreOf('a1')).toMatchObject({ requirementsVersion: newer });
    });
  });

  describe('while the Requirements are saved', () => {
    let older: number;

    beforeEach(() => {
      older = repository.seedVersion(JOB, [postgres, python]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      repository.seedApplication('a2', JOB, { status: 'readable', text: POSTGRES_CV });
    });

    /** `a1` ends with the score of the older version, no old vector is left, and it can be scored again. */
    const expectNormalEnd = async (scoring: Promise<unknown>) => {
      expect(await scoring).toEqual({ outcome: 'scored', overall: expect.closeTo(0.727273, 5) });
      // Behind the current version, which is what a Re-check looks for.
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored', requirementsVersion: older });
      expect(repository.versionsWithVectors(JOB)).toEqual([]);

      await service.score(target('a1'));
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored', requirementsVersion: older + 1 });
      expect(repository.versionsWithVectors(JOB)).toEqual([older + 1]);
    };
    const saveNow = () => void repository.saveRequirements(JOB, [postgres]);
    const onEmbed = (kind: EmbedKind, other: () => void | Promise<void>) => {
      embedder.beforeAnswer = async () => {
        if (embedder.calls.at(-1)!.kind !== kind) return;
        embedder.beforeAnswer = null;
        await other();
      };
    };

    it.each<[string, () => void]>([
      ['before it reads the vectors', () => repository.beforeNext.set('findRequirementVectors', saveNow)],
      ['while it embeds the Requirements', () => onEmbed('query', saveNow)],
      ['just before it stores the vectors', () => repository.beforeNext.set('saveRequirementVectors', saveNow)],
      [
        'between storing the vectors and reading them back',
        () =>
          repository.beforeNext.set('saveRequirementVectors', () =>
            repository.beforeNext.set('findRequirementVectors', saveNow),
          ),
      ],
      ['after it has read them back', () => repository.beforeNext.set('deleteOutdatedRequirementVectors', saveNow)],
      ['while it embeds the CV', () => onEmbed('document', saveNow)],
    ])('a first scoring ends normally when the save lands %s', async (_when, arrange) => {
      arrange();

      await expectNormalEnd(service.score(target('a1')));
    });

    it.each<[string, () => void]>([
      ['before it reads them', () => repository.beforeNext.set('findRequirementVectors', saveNow)],
      ['while it embeds the CV', () => onEmbed('document', saveNow)],
    ])('a scoring that finds stored vectors ends normally when they are gone %s', async (_when, arrange) => {
      await service.score(target('a2'));
      expect(repository.versionsWithVectors(JOB)).toEqual([older]);
      arrange();

      await expectNormalEnd(service.score(target('a1')));
    });

    it('a scoring leaves no vectors behind when the Requirements were emptied', async () => {
      onEmbed('query', () => void repository.saveRequirements(JOB, []));

      expect(await service.score(target('a1'))).toMatchObject({ outcome: 'scored' });

      expect(repository.versionsWithVectors(JOB)).toEqual([]);
    });

    it('a scoring that failed after it stored them leaves none behind either', async () => {
      onEmbed('query', saveNow);
      repository.beforeNext.set('deleteOutdatedRequirementVectors', () => (embedder.failWith = new EmbedderError('down')));

      expect(await service.score(target('a1'))).toEqual({ outcome: 'not_scored', reason: 'embedder_failed' });

      expect(repository.versionsWithVectors(JOB)).toEqual([]);
    });

    it('a late score of the older version does not replace the newer one', async () => {
      onEmbed('document', async () => {
        saveNow();
        await service.score(target('a1'));
      });

      await service.score(target('a1'));

      expect(embedder.callsOfKind('document')).toHaveLength(2);
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored', requirementsVersion: older + 1 });
      expect(repository.versionsWithVectors(JOB)).toEqual([older + 1]);
    });

    it('a Re-check goes on with the vectors it has, and stores no older ones', async () => {
      const run = { requirements: { version: older, requirements: [postgres, python] } };
      await service.score(target('a1'), { run });
      saveNow();

      expect(await service.score(target('a2'), { run })).toMatchObject({ outcome: 'scored' });

      expect(repository.versionsWithVectors(JOB)).toEqual([]);
      expect(embedder.callsOfKind('query')).toHaveLength(1);
    });
  });

  describe('scoring the same CV again', () => {
    it('embeds it again after a Requirements edit, for the same score', async () => {
      repository.seedVersion(JOB, [postgres, python]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      const first = await service.score(target('a1'));

      const newer = repository.seedVersion(JOB, [postgres, python]);
      const second = await service.score(target('a1'));

      expect(embedder.callsOfKind('document')).toHaveLength(2);
      expect(second).toEqual(first);
      expect(second).toEqual({ outcome: 'scored', overall: expect.closeTo(0.727273, 5) });
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored', requirementsVersion: newer });
    });

    it('scores a changed CV by its new text', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      await service.score(target('a1'));

      repository.replaceCv('a1', { status: 'readable', text: OTHER_CV });

      // The painting CV's chunk has no postgres in it: 1 . 0 + 0 . 0 + 0 . 1 = 0.
      expect(await service.score(target('a1'))).toEqual({ outcome: 'scored', overall: 0 });
    });

    it.each([
      ['another embedding model', () => (embedder.model = 'newer-model')],
      ['the same model with longer vectors', () => (embedder.dimensions = 4)],
    ])('scores a newer version of the Requirements with %s', async (_name, change) => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      await service.score(target('a1'));

      change();
      const newer = repository.seedVersion(JOB, [postgres]);

      expect(await service.score(target('a1'))).toMatchObject({ outcome: 'scored' });
      expect(repository.scoreOf('a1')).toMatchObject({ requirementsVersion: newer, model: embedder.model });
    });

    it('turns an earlier not-scored row into a scored one once the embedder works again', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      embedder.failWith = new EmbedderError('down');
      await service.score(target('a1'));
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'not_scored', reason: 'embedder_failed' });

      embedder.failWith = null;
      await service.score(target('a1'));

      expect(repository.scores.size).toBe(1);
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored' });
    });
  });

  describe('in a run', () => {
    it('takes the Requirements from the run and reads their vectors once for all its Applications', async () => {
      const version = repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });
      repository.seedApplication('a2', JOB, { status: 'readable', text: OTHER_CV });
      const run = { requirements: { version, requirements: [postgres] } };

      await service.score(target('a1'), { run });
      const readsAfterFirst = repository.reads.requirementVectors;
      await service.score(target('a2'), { run });

      expect(repository.reads.requirements).toBe(0);
      expect(repository.reads.requirementVectors).toBe(readsAfterFirst);
      expect(repository.scoreOf('a2')).toMatchObject({ status: 'scored', requirementsVersion: version });
    });

    it('takes the CV text the caller already read', async () => {
      repository.seedVersion(JOB, [postgres]);
      repository.seedApplication('a1', JOB, { status: 'readable', text: POSTGRES_CV });

      await service.score(target('a1'), {
        cv: { status: 'readable', text: POSTGRES_CV },
      });

      expect(repository.reads.cvText).toBe(0);
      expect(repository.scoreOf('a1')).toMatchObject({ status: 'scored' });
    });
  });
});
