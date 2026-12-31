import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CHUNKER_VERSION,
  chunkCvText,
  scoreApplication,
  type EmbeddedVector,
  type Requirement,
} from '@repo/shared';
import { EMBEDDER, EmbedderError, type EmbedKind, type Embedder, type EmbedResult } from '../embedding/embedder.js';
import type {
  NotScoredReason,
  RequirementVector,
  ScoreOptions,
  ScoreOutcome,
  ScoreTarget,
} from './embedding-match.js';
import { EmbeddingMatchRepository } from './embedding-match.repository.js';

/**
 * Scores one Application against its Job's current Requirements (Layer 3, ADR-0008,
 * `.scratch/candidate-matching/layer3-spec.md` "Scoring flow"). Nothing here retries: a caller (the
 * submit, Re-check, the re-embed command) calls `score` and decides what to do with the outcome.
 * Idempotent, and safe to run twice at once: scoring the same Application again replaces its row
 * (unless that one is better, `EmbeddingMatchRepository.saveScore`), and Requirement vectors are only
 * ever embedded when missing. The CV is embedded every time and its vectors are never stored: they
 * would be the largest thing in the database, and only a later scoring would read them (ADR-0011).
 */
@Injectable()
export class EmbeddingMatchService {
  private readonly logger = new Logger(EmbeddingMatchService.name);

  constructor(
    private readonly repository: EmbeddingMatchRepository,
    /** Null when Layer 3 is off (`EMBEDDING_PROVIDER` unset). */
    @Inject(EMBEDDER) private readonly embedder: Embedder | null,
  ) {}

  /** False when Layer 3 is off: `score` then does nothing, and callers should not look for work. */
  get enabled(): boolean {
    return this.embedder !== null;
  }

  /** The embedder's daily limit is used up, so a `score` that needs it can only fail. */
  get paused(): boolean {
    return Boolean(this.embedder?.pausedUntil);
  }

  async score(target: ScoreTarget, options: ScoreOptions = {}): Promise<ScoreOutcome> {
    const { companyId, jobId, applicationId } = target;
    if (!this.embedder) return { outcome: 'disabled' };

    const { run } = options;
    const current = run?.requirements ?? (await this.repository.findCurrentRequirements(companyId, jobId));
    if (!current || current.requirements.length === 0) {
      // The Requirements were emptied after the submit wrote its `pending` row. There is nothing to
      // score against, so drop the row ("no row = no state"), or its state stays "scoring" for
      // ever. Only a `pending` row goes: a scored or not-scored row keeps its history.
      await this.repository.deletePendingScore(companyId, jobId, applicationId);
      return { outcome: 'no_requirements' };
    }

    const cv = options.cv ?? (await this.repository.findCvText(companyId, jobId, applicationId));
    if (!cv) return { outcome: 'no_cv' };

    const requirementsVersion = current.version;
    const notScored = async (reason: NotScoredReason, model: string | null): Promise<ScoreOutcome> => {
      await this.repository.saveScore({
        status: 'not_scored',
        reason,
        model,
        companyId,
        jobId,
        applicationId,
        requirementsVersion,
      });
      return { outcome: 'not_scored', reason };
    };

    // `failed` ("the browser could not read it") is as unusable as `unreadable`.
    if (cv.status !== 'readable') return notScored('cv_unreadable', null);
    const chunks = chunkCvText(cv.text);
    if (chunks.length === 0) return notScored('cv_unreadable', null);

    let requirementVectors: RequirementVector[];
    let cvVectors: EmbedResult;
    try {
      requirementVectors =
        run?.requirementVectors ??
        (await this.ensureRequirementVectors(
          companyId,
          jobId,
          requirementsVersion,
          current.requirements,
          this.embedder,
          options.signal,
        ));
      if (run) run.requirementVectors = requirementVectors;
      cvVectors = await this.embedChecked(this.embedder, chunks, 'document', options.signal);
    } catch (error) {
      if (!(error instanceof EmbedderError)) throw error;
      this.logger.warn(`Embedding failed for application ${applicationId}: ${error.message}`);
      if (options.keepRowOnEmbedderFailure) return { outcome: 'embedder_failed' };
      return notScored('embedder_failed', null);
    }

    const { model } = cvVectors;
    const byRequirement: Record<string, EmbeddedVector> = {};
    for (const row of requirementVectors) byRequirement[row.requirementId] = row;
    const scored = scoreApplication(
      byRequirement,
      cvVectors.vectors.map((vector) => ({ model, vector })),
      current.requirements.map(({ id, tier }) => ({ id, tier })),
    );

    if (!scored.ok) {
      switch (scored.reason) {
        case 'model_mismatch':
        case 'length_mismatch':
          return notScored('model_changed', model);
        case 'no_chunks':
          return notScored('cv_unreadable', null);
        case 'missing_requirement_vector':
          // ensureRequirementVectors returns a vector for every Requirement, also when a save deleted
          // the stored ones meanwhile, so this is a bug.
          throw new Error(`No vector for a Requirement of job ${jobId} version ${requirementsVersion}`);
      }
    }
    // A non-empty list always yields a number; `overall: null` is only for an empty one.
    if (scored.overall === null) return { outcome: 'no_requirements' };

    await this.repository.saveScore({
      status: 'scored',
      model,
      scores: scored.requirements,
      overall: scored.overall,
      chunkerVersion: CHUNKER_VERSION,
      companyId,
      jobId,
      applicationId,
      requirementsVersion,
    });
    return { outcome: 'scored', overall: scored.overall };
  }

  /**
   * Ends an Application that is still `pending` as `not_scored / embedder_failed`, for a caller whose
   * scoring did not get as far as a result. Any other row is left alone, so a call that comes late
   * cannot replace what a Re-check has written since.
   */
  async failPending({ companyId, jobId, applicationId }: ScoreTarget): Promise<void> {
    await this.repository.failPendingScore(companyId, jobId, applicationId);
  }

  /**
   * The vectors of every Requirement of the version. Missing ones are embedded as queries
   * in one call and written insert-or-ignore, then everything is read back: if another run
   * stored the same Requirement first, its row is the one used, so both runs score against the
   * same vectors and neither fails.
   *
   * A save of the Requirements can land at any point in here, and deletes the stored vectors of this
   * version. The run then ends with the vectors it has in memory, and leaves none behind. Its score is
   * one of the older version, so a Re-check scores the Application again.
   */
  private async ensureRequirementVectors(
    companyId: string,
    jobId: string,
    version: number,
    requirements: Requirement[],
    embedder: Embedder,
    signal: AbortSignal | undefined,
  ): Promise<RequirementVector[]> {
    const stored = await this.repository.findRequirementVectors(companyId, jobId, version);
    const have = new Set(stored.map((row) => row.requirementId));
    const missing = requirements.filter((requirement) => !have.has(requirement.id));
    if (missing.length === 0) return stored;

    const embedded = await this.embedChecked(
      embedder,
      missing.map((requirement) => requirement.text),
      'query',
      signal,
    );
    const made = missing.map((requirement, index) => ({
      requirementId: requirement.id,
      model: embedded.model,
      dimensions: embedded.dimensions,
      vector: embedded.vectors[index]!,
    }));
    await this.repository.saveRequirementVectors(companyId, jobId, version, made);
    const readBack = await this.repository.findRequirementVectors(companyId, jobId, version);
    await this.repository.deleteOutdatedRequirementVectors(companyId, jobId, version);
    // Later ones win: what the database holds goes before what this run has in memory.
    const byRequirement = new Map([...stored, ...made, ...readBack].map((row) => [row.requirementId, row]));
    return [...byRequirement.values()];
  }

  /**
   * Embeds `texts` and checks what the database cannot: one vector per text, each as long as the
   * declared `dimensions` (ADR-0008, gate result: a wrong-length `real[]` is accepted by Postgres).
   * Callers must pass non-blank texts only: the Embedder skips blanks (ticket 03).
   */
  private async embedChecked(
    embedder: Embedder,
    texts: string[],
    kind: EmbedKind,
    signal: AbortSignal | undefined,
  ): Promise<EmbedResult> {
    const result = await embedder.embed(texts, kind, { signal });
    if (result.vectors.length !== texts.length) {
      throw new EmbedderError(`Expected ${texts.length} vectors, got ${result.vectors.length}`);
    }
    if (result.vectors.some((vector) => vector.length !== result.dimensions)) {
      throw new EmbedderError(`A vector is not ${result.dimensions} long`);
    }
    return result;
  }
}
