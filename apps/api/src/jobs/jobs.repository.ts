import { Injectable } from '@nestjs/common';
import type { Requirement, ScreeningRule } from '@repo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_STAGES } from './job.js';
import type {
  Job,
  JobStatus,
  JobWithRequirements,
  JobWithStages,
  PublicLabel,
  RequirementVersion,
  Stage,
  StageKind,
} from './job.js';

@Injectable()
export class JobsRepository {
  constructor(private readonly prisma: PrismaService) { }

  async slugExists(companyId: string, slug: string): Promise<boolean> {
    const row = await this.prisma.db.orm.public.Job.where({ companyId, slug }).first();
    return row !== null;
  }

  private get jobs() {
    return this.prisma.db.orm.public.Job;
  }

  private get requirementVersions() {
    return this.prisma.db.orm.public.JobRequirementVersion;
  }

  private get formVersions() {
    return this.prisma.db.orm.public.FormVersion;
  }

  async createWithStages(input: {
    companyId: string;
    title: string;
    slug: string;
    description: string | null;
    createdById: string;
  }): Promise<JobWithRequirements> {
    return this.prisma.db.transaction(async (tx) => {
      const jobRow = await tx.orm.public.Job.create(input);

      const stageRows = await tx.orm.public.Stage.createAll(
        DEFAULT_STAGES.map((stage) => ({
          ...stage,
          companyId: input.companyId,
          jobId: jobRow.id,
        })),
      );

      return {
        ...toJob(jobRow),
        stages: sortStages(stageRows.map(toStage)),
        requirements: [],
        requirementsVersion: 0,
      };
    });
  }

  async findAllForCompany(companyId: string): Promise<Job[]> {
    const rows = await this.jobs
      .where({ companyId })
      .orderBy((job) => job.createdAt.desc())
      .all();
    return rows.map(toJob);
  }

  async findBySlug(companyId: string, slug: string): Promise<JobWithStages | null> {
    const row = await this.jobs
      .where({ companyId, slug })
      .include('stages')
      .first();
    if (!row) return null;
    return { ...toJob(row), stages: sortStages(row.stages.map(toStage)) };
  }

  /**
   * How many Applications the job holds, counting no further than `upTo`, whatever their status (a
   * rejected one still counts, so the number never goes down). The Edit limit reads it. It selects
   * ids under a LIMIT instead of `count(*)`, which would read every Application of the Job.
   */
  async countApplicationsUpTo(companyId: string, jobId: string, upTo: number): Promise<number> {
    const rows = await this.prisma.db.orm.public.Application.where({ companyId, jobId })
      .select('id')
      .limit(upTo)
      .all();
    return rows.length;
  }

  /**
   * Which of these Jobs hold at least `limit` Applications, whatever their status: one statement for
   * all of them (`GROUP BY job_id HAVING`). Unlike `countApplicationsUpTo` it reads every Application of
   * these Jobs, which the Application limit keeps few.
   */
  async findJobIdsHolding(companyId: string, jobIds: string[], limit: number): Promise<Set<string>> {
    if (jobIds.length === 0) return new Set();
    const rows = await this.prisma.db.orm.public.Application.where({ companyId })
      .where((application) => application.jobId.in(jobIds))
      .groupBy('jobId')
      .having((having) => having.count().gte(limit))
      .aggregate((aggregate) => ({ held: aggregate.count() }));
    return new Set(rows.map((row) => row.jobId));
  }

  /** The job's current Requirements: its highest `job_requirement_versions.version`, or null. */
  async findLatestRequirementVersion(jobId: string): Promise<RequirementVersion | null> {
    const row = await this.requirementVersions
      .where({ jobId })
      .orderBy((v) => v.version.desc())
      .first();
    return row ? toRequirementVersion(row) : null;
  }

  /**
   * Inserts the next version of a job's Requirements, and deletes the stored vectors of the older ones
   * in the same transaction: only the current version's are used again. `version` is the caller's
   * "current + 1"; if another save took that number first, UNIQUE (job_id, version) raises a unique
   * violation (the service answers 409) and nothing is deleted. The versions themselves are never
   * updated or deleted here.
   *
   * The delete goes last, so that little time passes before the commit: a scoring on an older version
   * that stores its vectors in that time leaves them behind
   * (`EmbeddingMatchRepository.deleteOutdatedRequirementVectors`).
   */
  async createRequirementVersion(input: {
    companyId: string;
    jobId: string;
    version: number;
    requirements: Requirement[];
  }): Promise<RequirementVersion> {
    const { companyId, jobId, version } = input;
    return this.prisma.db.transaction(async (tx) => {
      const { JobRequirementVersion, RequirementEmbedding } = tx.orm.public;
      const created = await JobRequirementVersion.create(input);
      await RequirementEmbedding.where({ companyId, jobId })
        .where((row) => row.version.lt(version))
        .deleteAndCount();
      return toRequirementVersion(created);
    });
  }

  async update(
    id: string,
    changes: { title?: string; description?: string | null },
  ): Promise<Job | null> {
    const row = await this.jobs.where({ id }).updateFirst(changes);
    return row ? toJob(row) : null;
  }

  /**
   * Replaces the job's whole list of Highlighted questions in one statement. Returns null if the job
   * is gone. Deliberately unconditional, unlike the other writes here (`.claude/rules/api.md`,
   * "Concurrency"): the list is a display preference, so two people saving at once is
   * last-write-wins and no data is lost.
   */
  async replaceHighlightedQuestionKeys(id: string, keys: string[]): Promise<Job | null> {
    const row = await this.jobs.where({ id }).updateFirst({ highlightedQuestionKeys: keys });
    return row ? toJob(row) : null;
  }

  /**
   * Replaces the job's whole list of rating Criteria in one statement. Returns null if the job is
   * gone. Deliberately unconditional, like `replaceHighlightedQuestionKeys` and unlike the other
   * writes here (`.claude/rules/api.md`, "Concurrency"): the list is a preference, so two people
   * saving at once is last-write-wins and no data is lost (the Ratings already given are untouched).
   */
  async replaceRatingCriteria(id: string, keys: string[]): Promise<Job | null> {
    const row = await this.jobs.where({ id }).updateFirst({ ratingCriteria: keys });
    return row ? toJob(row) : null;
  }

  /**
   * Replaces the job's whole list of Screening rules in one statement. Returns null if the job is
   * gone. Deliberately unconditional, like `replaceRatingCriteria` and unlike the other writes here
   * (`.claude/rules/api.md`, "Concurrency"): the list is a setting, so two people saving at once is
   * last-write-wins and no data is lost.
   */
  async replaceScreeningRules(id: string, rules: ScreeningRule[]): Promise<Job | null> {
    const row = await this.jobs.where({ id }).updateFirst({ screeningRules: rules });
    return row ? toJob(row) : null;
  }

  async hasPublishedForm(jobId: string): Promise<boolean> {
    const row = await this.formVersions
      .where({ jobId })
      .where((version) => version.publishedAt.isNotNull())
      .first();
    return row !== null;
  }

  /** Returns null if the job is already open. */
  async open(id: string, at: Date): Promise<Job | null> {
    const row = await this.jobs
      .where({ id })
      .where((job) => job.status.in(['draft', 'closed']))
      .updateFirst({ status: 'open', openedAt: at, closedAt: null });
    return row ? toJob(row) : null;
  }

  /** Returns null if the job is not open. */
  async close(id: string, at: Date): Promise<Job | null> {
    const row = await this.jobs
      .where({ id, status: 'open' })
      .updateFirst({ status: 'closed', closedAt: at });
    return row ? toJob(row) : null;
  }


}

function toJob(row: {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  status: JobStatus;
  openedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  highlightedQuestionKeys: unknown;
  ratingCriteria: unknown;
  screeningRules: unknown;
}): Job {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    status: row.status,
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    // The column is CHECKed to be a JSON array, and the service writes only checked UUID strings.
    highlightedQuestionKeys: row.highlightedQuestionKeys as string[],
    // Same reasoning: CHECKed to be a JSON array, and the service writes only catalog keys.
    ratingCriteria: row.ratingCriteria as string[],
    // Same reasoning: CHECKed to be a JSON array, and the service writes only rules that
    // `parseScreeningRules` accepted.
    screeningRules: row.screeningRules as ScreeningRule[],
  };
}

function toRequirementVersion(row: {
  companyId: string;
  jobId: string;
  version: number;
  requirements: unknown;
  createdAt: Date;
}): RequirementVersion {
  return {
    companyId: row.companyId,
    jobId: row.jobId,
    version: row.version,
    // CHECKed to be a JSON array, and the service writes only lists `requirementsSchema` accepted.
    requirements: row.requirements as Requirement[],
    createdAt: row.createdAt,
  };
}

function toStage(row: {
  id: string;
  name: string;
  position: number;
  kind: StageKind;
  publicLabel: PublicLabel;
}): Stage {
  return {
    id: row.id,
    name: row.name,
    position: row.position,
    kind: row.kind,
    publicLabel: row.publicLabel,
  };
}

const sortStages = (stages: Stage[]) => [...stages].sort((a, b) => a.position - b.position);