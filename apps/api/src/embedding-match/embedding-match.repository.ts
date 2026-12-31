import { Injectable } from '@nestjs/common';
import { or } from '@prisma/orm-postgres/orm-client';
import type { Requirement } from '@repo/shared';
import type { CurrentRequirements } from '../jobs/job.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CvTextRow, MatchScoreInput, RequirementVector } from './embedding-match.js';

/**
 * The only layer that touches Prisma for Layer 3 scoring (docs/db-schema.md §3.25 and §3.27). Every
 * read and write carries the company (and Job), copied from the Application by the caller.
 */
@Injectable()
export class EmbeddingMatchRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The CV text of the Application's uploaded CV file, or null when it has no CV file or that file
   * has no `cv_texts` row (the same two lookups as `PipelineRepository.findCvState`). The Job is part
   * of the filter, so an Application is never read through another Job.
   */
  async findCvText(companyId: string, jobId: string, applicationId: string): Promise<CvTextRow | null> {
    const { File, CvText } = this.prisma.db.orm.public;
    const file = await File.select('id')
      .where({ companyId, jobId, applicationId, purpose: 'cv', status: 'uploaded' })
      .first();
    if (!file) return null;
    const row = await CvText.select('status', 'text')
      .where({ companyId, jobId, fileId: file.id })
      .first();
    return row ? { status: row.status, text: row.text } : null;
  }

  /** The Job's current Requirements: its highest `job_requirement_versions.version`, or null. */
  async findCurrentRequirements(companyId: string, jobId: string): Promise<CurrentRequirements | null> {
    const row = await this.prisma.db.orm.public.JobRequirementVersion.where({ companyId, jobId })
      .orderBy((v) => v.version.desc())
      .first();
    // CHECKed to be a JSON array, and only lists `requirementsSchema` accepted are written.
    return row ? { version: row.version, requirements: row.requirements as Requirement[] } : null;
  }

  async findRequirementVectors(companyId: string, jobId: string, version: number): Promise<RequirementVector[]> {
    const rows = await this.prisma.db.orm.public.RequirementEmbedding.where({ companyId, jobId, version }).all();
    return rows.map((row) => ({
      requirementId: row.requirementId,
      model: row.model,
      dimensions: row.dimensions,
      vector: row.vector,
    }));
  }

  /**
   * Insert-or-ignore on UNIQUE (job_id, version, requirement_id): a row another run wrote first
   * is kept and this one is skipped, so two runs embedding the same Requirement never fail.
   * `onConflict: 'skip'` is documented on `createAndCount` in `@prisma/orm-family-sql`'s
   * `orm-client.d.mts` (`CreateConflictOptions`).
   */
  async saveRequirementVectors(
    companyId: string,
    jobId: string,
    version: number,
    rows: RequirementVector[],
  ): Promise<void> {
    if (rows.length === 0) return;
    await this.prisma.db.orm.public.RequirementEmbedding.createAndCount(
      rows.map((row) => ({ companyId, jobId, version, ...row })),
      { onConflict: 'skip', conflictOn: ['jobId', 'version', 'requirementId'] },
    );
  }

  /**
   * After storing vectors for `version`: deletes those of every version before the Job's current one,
   * unless `version` is still that one. A save of the Requirements does the same in its own transaction
   * (`JobsRepository.createRequirementVersion`), but it can't delete what a scoring stores after it.
   *
   * A few can still stay behind, when the vectors are stored after the save's delete and this looks for
   * the current version before the save commits. That is a very small window, and all they do is take space
   * until the next save deletes them (accepted in `.scratch/free-tier/spec.md`, "Match scores without
   * stored vectors"). The two statements need no transaction, because a Job's current version only ever
   * goes up.
   */
  async deleteOutdatedRequirementVectors(companyId: string, jobId: string, version: number): Promise<void> {
    const { JobRequirementVersion, RequirementEmbedding } = this.prisma.db.orm.public;
    const current = await JobRequirementVersion.select('version')
      .where({ companyId, jobId })
      .orderBy((v) => v.version.desc())
      .first();
    if (!current || current.version <= version) return;
    await RequirementEmbedding.where({ companyId, jobId })
      .where((row) => row.version.lt(current.version))
      .deleteAndCount();
  }

  /**
   * Deletes the Application's score row only while it is `pending` (the status is part of the
   * filter, so a `scored` or `not_scored` row is never touched). Returns how many rows went (0 or 1).
   */
  async deletePendingScore(companyId: string, jobId: string, applicationId: string): Promise<number> {
    return this.prisma.db.orm.public.ApplicationMatchScore.where({
      companyId,
      jobId,
      applicationId,
      status: 'pending',
    }).deleteAndCount();
  }

  /**
   * Ends the Application's score row as `not_scored / embedder_failed` only while it is `pending`
   * (the status is part of the filter, so a result written in the meantime wins). `updatedAt` is set
   * here because the column default only applies to inserts. Returns how many rows changed (0 or 1).
   */
  async failPendingScore(companyId: string, jobId: string, applicationId: string): Promise<number> {
    return this.prisma.db.orm.public.ApplicationMatchScore.where({
      companyId,
      jobId,
      applicationId,
      status: 'pending',
    }).updateAndCount({ status: 'not_scored', reason: 'embedder_failed', updatedAt: new Date() });
  }

  /**
   * Writes the Application's one score row (UNIQUE (application_id)), over an earlier one unless that
   * one is better: a row of a newer Requirements version stays, and so does a score of the same
   * version when this is a failure of the embedder. Runs overlap, so the UPDATE carries the condition.
   *
   * An insert-or-ignore and then an UPDATE, because the ORM's `upsert` takes no condition for its
   * update (`orm-client.d.mts` of `@prisma/orm-family-sql`). The insert goes first: after it there is
   * a row, so nobody can insert a better one unseen. `updatedAt` is set here because the column
   * default only applies to inserts.
   */
  async saveScore(input: MatchScoreInput): Promise<void> {
    const { companyId, jobId, applicationId, requirementsVersion } = input;
    const values =
      input.status === 'scored'
        ? {
            status: 'scored' as const,
            reason: null,
            model: input.model,
            // A spread: a Record<string, number> is not yet a JsonValue.
            scores: { ...input.scores },
            score: input.overall,
            chunkerVersion: input.chunkerVersion,
          }
        : {
            status: 'not_scored' as const,
            reason: input.reason,
            model: input.model,
            scores: {},
            score: null,
            chunkerVersion: null,
          };
    const { ApplicationMatchScore } = this.prisma.db.orm.public;
    const inserted = await ApplicationMatchScore.createAndCount(
      [{ companyId, jobId, applicationId, requirementsVersion, ...values }],
      { onConflict: 'skip', conflictOn: ['applicationId'] },
    );
    if (inserted > 0) return;
    const embedderFailed = input.status === 'not_scored' && input.reason === 'embedder_failed';
    await ApplicationMatchScore.where({ companyId, jobId, applicationId })
      .where((row) => row.requirementsVersion.lte(requirementsVersion))
      .with(
        (rows) =>
          embedderFailed &&
          rows.where((row) => or(row.status.neq('scored'), row.requirementsVersion.lt(requirementsVersion))),
      )
      .updateAndCount({ requirementsVersion, ...values, updatedAt: new Date() });
  }
}
