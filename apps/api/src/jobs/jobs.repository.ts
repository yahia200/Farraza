import { Injectable } from '@nestjs/common';
import type { Requirement, ScreeningRule } from '@repo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_STAGES } from './job.js';
import type {
  Job,
  JobStatus,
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
  }): Promise<JobWithStages> {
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
    const latest = await this.findLatestRequirementVersion(row.id);
    return {
      ...toJob(row),
      stages: sortStages(row.stages.map(toStage)),
      requirements: latest?.requirements ?? [],
      requirementsVersion: latest?.version ?? 0,
    };
  }

  /**
   * How many Applications the job holds, whatever their status (a rejected one still counts, so the
   * number never goes down). One `count(*)` filtered by company and job; the Edit limit reads it.
   * `count` comes back as a bigint-capable value in the types, hence `Number` (as `PrismaMfaStore`).
   */
  async countApplications(companyId: string, jobId: string): Promise<number> {
    const { count } = await this.prisma.db.orm.public.Application.where({ companyId, jobId }).aggregate(
      (aggregate) => ({ count: aggregate.count() }),
    );
    return Number(count);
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
   * Inserts the next version of a job's Requirements in one statement. `version` is the caller's
   * "current + 1"; if another save took that number first, UNIQUE (job_id, version) raises a unique
   * violation (the service answers 409). Rows are never updated or deleted here.
   */
  async createRequirementVersion(input: {
    companyId: string;
    jobId: string;
    version: number;
    requirements: Requirement[];
  }): Promise<RequirementVersion> {
    return toRequirementVersion(await this.requirementVersions.create(input));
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