import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { AuthorizationService } from '@nestjs/authorization';
import { matchRequirements, missedMustHave } from '@repo/shared';
import type { Queue } from 'bullmq';
import type { Membership } from '../companies/company.js';
import type { ScoringRun } from '../embedding-match/embedding-match.js';
import { EmbeddingMatchService } from '../embedding-match/embedding-match.service.js';
import type { JobWithRequirements } from '../jobs/job.js';
import { JobPolicy } from '../jobs/job.policy.js';
import { JobsService } from '../jobs/jobs.service.js';
import type { User } from '../users/user.js';
import { RECHECK_CHUNK_SIZE, RECHECK_QUEUE, recheckJobId } from './recheck.constants.js';
import {
  RecheckRepository,
  type CurrentRequirements,
  type RecheckCandidate,
  type ScoredRecheckCandidate,
} from './recheck.repository.js';

/** What a queued run carries: ids only, so a retry always re-reads the current Requirements. */
export interface RecheckJobData {
  companyId: string;
  jobId: string;
  /** How many Applications needed a Re-check when the run was queued (the first `total`). */
  total: number;
}

export interface RecheckProgress {
  processed: number;
  total: number;
}

export type RecheckStatus =
  | { state: 'running'; processed: number; total: number }
  | {
      state: 'idle';
      /** The last finished run of this Job, or null if it never ran (or the record was removed). */
      lastRun: { finishedAt: string | null; processed: number; failed: boolean } | null;
      /** How many Applications a Re-check would touch now, as `count` answers. */
      count: number;
    };

const ACTIVE_STATES = new Set(['waiting', 'active', 'delayed', 'prioritized', 'waiting-children']);

@Injectable()
export class RecheckService {
  constructor(
    private readonly jobs: JobsService,
    private readonly repository: RecheckRepository,
    private readonly authorization: AuthorizationService,
    @InjectQueue(RECHECK_QUEUE) private readonly queue: Queue,
    /** The Layer 3 step (ticket 11); `enabled` is false when no embedder is configured. */
    private readonly embeddingMatch: EmbeddingMatchService,
  ) {}

  /**
   * How many Applications a Re-check would touch now (each once, whichever steps it needs). Zero
   * when the Job has no version.
   */
  async count(membership: Membership, jobSlug: string): Promise<{ count: number }> {
    const job = await this.jobs.getWithRequirements(membership, jobSlug);
    return { count: await this.countNeeding(membership.company.id, job.id, currentOf(job)) };
  }

  /**
   * Queues a Re-check for the Job and answers its status. One run per Job: the BullMQ jobId is
   * stable, so while a run is waiting or active this does nothing. A finished run keeps its jobId
   * (it is the "last run" the status route reads), so it is removed before the next one is added.
   * Nothing is queued when no Application needs a Re-check.
   */
  async start(
    user: User,
    membership: Membership,
    jobSlug: string,
  ): Promise<RecheckStatus> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);
    const job = await this.jobs.getWithRequirements(membership, jobSlug);
    const id = recheckJobId(job.id);

    const existing = await this.queue.getJob(id);
    if (existing) {
      if (ACTIVE_STATES.has(await existing.getState())) {
        return this.toStatus(existing, membership.company.id, job.id);
      }
      // Not `existing.remove()`, which throws when another start has just removed it.
      await this.queue.remove(id);
    }

    const total = await this.countNeeding(membership.company.id, job.id, currentOf(job));
    // Any finished run was removed above, so there is no last run to report.
    if (total === 0) return { state: 'idle', lastRun: null, count: 0 };

    const data: RecheckJobData = { companyId: membership.company.id, jobId: job.id, total };
    // Retried up to 3 times with a growing delay: the run is idempotent (`run`), so a retry only
    // repeats what is still missing.
    const queued = await this.queue.add('recheck', data, {
      jobId: id,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
    });
    return this.toStatus(queued, membership.company.id, job.id);
  }

  /** Running with progress, or idle with the last finished run and the count. */
  async status(membership: Membership, jobSlug: string): Promise<RecheckStatus> {
    const job = await this.jobs.get(membership, jobSlug);
    const queued = await this.queue.getJob(recheckJobId(job.id));
    if (!queued) {
      return { state: 'idle', lastRun: null, count: await this.countNow(membership.company.id, job.id) };
    }
    return this.toStatus(queued, membership.company.id, job.id);
  }

  /**
   * The processor body. Walks the Applications that need a Re-check once, in id order: each chunk
   * re-reads the Job's current Requirements version number first (the list and its vectors are read
   * only when that number changes), takes the next `chunkSize` behind it after the last one done,
   * writes their results (upserts, so a retried or re-run chunk is safe) and reports progress. An
   * edit saved mid-run therefore makes the next chunk use the new version and start over, so the
   * run ends with everything on the latest version.
   * `total` is counted when the run starts and again only after such an edit (`processed` plus
   * what needs the new version). An Application that falls behind afterwards, below the cursor, is
   * left for the next Re-check, and one submitted mid-run is checked at submit.
   */
  async run(
    data: Pick<RecheckJobData, 'companyId' | 'jobId'>,
    report: (progress: RecheckProgress) => Promise<void>,
    chunkSize = RECHECK_CHUNK_SIZE,
  ): Promise<{ processed: number }> {
    const { companyId, jobId } = data;
    let processed = 0;
    // What the run has to get through: counted when the run starts and again after an edit.
    let total = 0;
    // The last Application of the previous chunk: the next one starts after it.
    let after: string | null = null;
    // What has been read of the version being worked on, shared by every Application scored.
    let scoring: ScoringRun | null = null;

    for (;;) {
      const version = await this.repository.findCurrentVersion(companyId, jobId);
      if (version === null) break;
      if (version !== scoring?.requirements.version) {
        const requirements = await this.repository.findCurrentRequirements(companyId, jobId);
        if (!requirements) break;
        scoring = { requirements };
        // An edit landed: Applications before the cursor are behind again, so start over.
        after = null;
        total = processed + (await this.countNeeding(companyId, jobId, requirements));
      }
      const current: CurrentRequirements = scoring.requirements;
      const layer3 = this.scoresToo(current);
      // Both selections walk by id from the cursor, so each Application is read and tried once per
      // version. That also ends a run while the embedder is down, when an Application that ended
      // "embedder failed" still needs scoring.
      const chunk: (RecheckCandidate | ScoredRecheckCandidate)[] = layer3
        ? await this.repository.findNeedingWithScores(companyId, jobId, current.version, chunkSize, after)
        : await this.repository.findNeeding(companyId, jobId, current.version, chunkSize, after);
      if (chunk.length === 0) break;

      for (const candidate of chunk) {
        const { applicationId, text } = candidate;
        // Without Layer 3, an Application is selected for the keyword step alone.
        const scored = 'needsScore' in candidate ? candidate : null;
        if (!scored || scored.needsKeywords) {
          const results = matchRequirements(current.requirements, text);
          await this.repository.saveResult({
            companyId,
            jobId,
            applicationId,
            version: current.version,
            results,
            missedMustHave: missedMustHave(current.requirements, results),
          });
        }
        // The Layer 3 step. Its outcome is already stored by the scoring service (a score, or a
        // "not scored" reason); an error that is not the embedder's (the database) fails the run.
        // The selection joins `cv_texts` on `readable`, so the CV text is already in hand.
        if (scored?.needsScore) {
          await this.embeddingMatch.score(
            { companyId, jobId, applicationId },
            { run: scoring, cv: { status: 'readable', text, createdAt: scored.cvCreatedAt } },
          );
        }
      }

      processed += chunk.length;
      after = chunk[chunk.length - 1]!.applicationId;
      // Never past the total: an Application that turned up after the count can still be picked up.
      total = Math.max(total, processed);
      await report({ processed, total });
    }

    // Counted ones can leave the selection before their turn (rejected, say): end on done, not short.
    if (processed < total) await report({ processed, total: processed });

    return { processed };
  }

  /** Layer 3 is on only when an embedder is configured and there is something to score against. */
  private scoresToo(current: CurrentRequirements): boolean {
    return this.embeddingMatch.enabled && current.requirements.length > 0;
  }

  /** The count a run would work through: the keyword step alone, or with the Layer 3 step. */
  private countNeeding(companyId: string, jobId: string, current: CurrentRequirements): Promise<number> {
    return this.scoresToo(current)
      ? this.repository.countNeedingWithScores(companyId, jobId, current.version)
      : this.repository.countNeeding(companyId, jobId, current.version);
  }

  /**
   * The count for an idle status. Read only there, so polls during a run cost no extra query. Zero
   * when the Job has no version.
   */
  private async countNow(companyId: string, jobId: string): Promise<number> {
    const current = await this.repository.findCurrentRequirements(companyId, jobId);
    return current ? this.countNeeding(companyId, jobId, current) : 0;
  }

  private async toStatus(
    queued: {
      data: unknown;
      progress: unknown;
      returnvalue: unknown;
      finishedOn?: number;
      getState(): Promise<string>;
    },
    companyId: string,
    jobId: string,
  ): Promise<RecheckStatus> {
    const state = await queued.getState();
    if (ACTIVE_STATES.has(state)) {
      const progress = asProgress(queued.progress);
      const total = (queued.data as Partial<RecheckJobData>).total ?? 0;
      return { state: 'running', processed: progress?.processed ?? 0, total: progress?.total ?? total };
    }
    const result = queued.returnvalue as { processed?: number } | undefined;
    return {
      state: 'idle',
      lastRun: {
        finishedAt: queued.finishedOn ? new Date(queued.finishedOn).toISOString() : null,
        processed: result?.processed ?? asProgress(queued.progress)?.processed ?? 0,
        failed: state !== 'completed',
      },
      count: await this.countNow(companyId, jobId),
    };
  }
}

/** The Job's current Requirements as `JobsService.getWithRequirements` read them (version 0: none saved). */
function currentOf(job: JobWithRequirements): CurrentRequirements {
  return { version: job.requirementsVersion, requirements: job.requirements };
}

function asProgress(value: unknown): RecheckProgress | null {
  if (typeof value !== 'object' || value === null) return null;
  const { processed, total } = value as Record<string, unknown>;
  return typeof processed === 'number' && typeof total === 'number' ? { processed, total } : null;
}
