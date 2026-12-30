import { Inject, Injectable } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import {
  matchRequirements,
  missedMustHave,
  type RecheckBatchAnswer,
  type RecheckBatchInput,
  type RecheckCount,
} from '@repo/shared';
import type { Membership } from '../companies/company.js';
import { EMBEDDER, type Embedder } from '../embedding/embedder.js';
import type { ScoringRun } from '../embedding-match/embedding-match.js';
import { EmbeddingMatchService } from '../embedding-match/embedding-match.service.js';
import type { JobWithRequirements } from '../jobs/job.js';
import { JobPolicy } from '../jobs/job.policy.js';
import { JobsService } from '../jobs/jobs.service.js';
import type { User } from '../users/user.js';
import { RECHECK_BATCH_MS, RECHECK_CHUNK_SIZE } from './recheck.constants.js';
import {
  RecheckRepository,
  type CurrentRequirements,
  type RecheckCandidate,
  type ScoredRecheckCandidate,
} from './recheck.repository.js';

@Injectable()
export class RecheckService {
  constructor(
    private readonly jobs: JobsService,
    private readonly repository: RecheckRepository,
    private readonly authorization: AuthorizationService,
    /** The Layer 3 step; `enabled` is false when no embedder is configured. */
    private readonly embeddingMatch: EmbeddingMatchService,
    /** Asked only whether it is paused. */
    @Inject(EMBEDDER) private readonly embedder: Embedder | null,
  ) {}

  /**
   * How many Applications a Re-check would touch now (each once, whichever steps it needs), and
   * whether scoring is paused: then only the keyword step counts. Zero when the Job has no version.
   */
  async count(membership: Membership, jobSlug: string): Promise<RecheckCount> {
    const job = await this.jobs.getWithRequirements(membership, jobSlug);
    return this.countNow(membership.company.id, job.id, currentOf(job));
  }

  /**
   * One batch of a run. The open page sends one after the other, each with the `after` and `version`
   * of the answer before (ADR-0010), so nothing about a run is stored here.
   *
   * It walks the Applications that need a Re-check in id order from the cursor, and starts no new one
   * after `RECHECK_BATCH_MS`, but always does at least one. The cursor means each Application is tried
   * once per run and version, which ends a run while the embedder is down: an Application that ended
   * "embedder failed" still needs scoring. An edit of the Requirements makes the run start over, so it
   * ends with everything on the latest version. Two runs at once only do the same work twice, because
   * results are upserts, and a run that was cut off leaves its rest for the next one.
   */
  async batch(
    user: User,
    membership: Membership,
    jobSlug: string,
    input: RecheckBatchInput,
  ): Promise<RecheckBatchAnswer> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);
    const startedAt = performance.now();
    const job = await this.jobs.getWithRequirements(membership, jobSlug);
    const companyId = membership.company.id;
    const jobId = job.id;
    let current = currentOf(job);
    // The cursor of another version says nothing: everything before it is behind again.
    let after = input.version === current.version ? input.after : null;
    let processed = 0;
    const timeIsUp = () => processed > 0 && performance.now() - startedAt >= RECHECK_BATCH_MS;

    // What has been read of this version, shared by every Application scored in the batch.
    const run: ScoringRun = { requirements: current };
    while (!timeIsUp()) {
      const chunk: (RecheckCandidate | ScoredRecheckCandidate)[] = this.scoresToo(current)
        ? await this.repository.findNeedingWithScores(companyId, jobId, current.version, RECHECK_CHUNK_SIZE, after)
        : await this.repository.findNeeding(companyId, jobId, current.version, RECHECK_CHUNK_SIZE, after);
      if (chunk.length === 0) break;
      for (const candidate of chunk) {
        if (timeIsUp()) break;
        if (await this.recheckOne(companyId, jobId, run, candidate)) processed += 1;
        after = candidate.applicationId;
      }
    }

    const latest = (await this.repository.findCurrentVersion(companyId, jobId)) ?? 0;
    if (latest !== current.version) {
      // An edit landed during the batch: the next one starts over on it.
      current = (await this.repository.findCurrentRequirements(companyId, jobId)) ?? current;
      after = null;
    }
    const left = await this.countNeeding(companyId, jobId, current, after);
    if (left > 0) return { done: false, processed, after, version: current.version, left };
    return { done: true, processed, ...(await this.countNow(companyId, jobId, current)) };
  }

  /** Does the steps one Application needs. False when there was nothing to do for it. */
  private async recheckOne(
    companyId: string,
    jobId: string,
    run: ScoringRun,
    candidate: RecheckCandidate | ScoredRecheckCandidate,
  ): Promise<boolean> {
    const { applicationId, text } = candidate;
    const { version, requirements } = run.requirements;
    // Without Layer 3, an Application is selected for the keyword step alone.
    const scored = 'needsScore' in candidate ? candidate : null;
    const needsKeywords = scored?.needsKeywords ?? true;
    // Asked per Application, because a pause can start in the middle of a batch.
    const needsScore = scored !== null && scored.needsScore && !this.isPaused();

    if (needsKeywords) {
      const results = matchRequirements(requirements, text);
      await this.repository.saveResult({
        companyId,
        jobId,
        applicationId,
        version,
        results,
        missedMustHave: missedMustHave(requirements, results),
      });
    }
    // The outcome is already stored by the scoring service (a score, or a "not scored" reason); an
    // error that is not the embedder's (the database) fails the request. The selection joins
    // `cv_texts` on `readable`, so the CV text is already in hand.
    if (needsScore) {
      await this.embeddingMatch.score(
        { companyId, jobId, applicationId },
        { run, cv: { status: 'readable', text, createdAt: scored.cvCreatedAt } },
      );
    }
    return needsKeywords || needsScore;
  }

  /** The embedder's daily limit is used up. */
  private isPaused(): boolean {
    return Boolean(this.embedder?.pausedUntil);
  }

  /** There is an embedder configured and something to score against. */
  private hasLayer3(current: CurrentRequirements): boolean {
    return this.embeddingMatch.enabled && current.requirements.length > 0;
  }

  private scoresToo(current: CurrentRequirements): boolean {
    return this.hasLayer3(current) && !this.isPaused();
  }

  /** What a run would work through from `after`: the keyword step alone, or with the Layer 3 step. */
  private countNeeding(
    companyId: string,
    jobId: string,
    current: CurrentRequirements,
    after: string | null,
  ): Promise<number> {
    return this.scoresToo(current)
      ? this.repository.countNeedingWithScores(companyId, jobId, current.version, after)
      : this.repository.countNeeding(companyId, jobId, current.version, after);
  }

  private async countNow(companyId: string, jobId: string, current: CurrentRequirements): Promise<RecheckCount> {
    return {
      count: await this.countNeeding(companyId, jobId, current, null),
      paused: this.hasLayer3(current) && this.isPaused(),
    };
  }
}

/** The Job's current Requirements as `JobsService.getWithRequirements` read them (version 0: none saved). */
function currentOf(job: JobWithRequirements): CurrentRequirements {
  return { version: job.requirementsVersion, requirements: job.requirements };
}
