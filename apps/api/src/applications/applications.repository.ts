import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { companyLogo, type FilePurpose, type FormFields, type Requirement, type ScreeningRule } from '@repo/shared';
import { isUniqueViolation } from '../common/db-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  lastApplicationStaleBefore,
  type CompanyOpenJobs,
  type FileToVerify,
  type NewApplication,
  type NewPendingFile,
  type OpenJob,
  type SubmitResult,
} from './application.js';

/** Thrown inside the submit transaction to roll it back when a file can't be attached. */
class FileConflict extends Error {
  constructor(readonly fileId: string) {
    super(`File ${fileId} could not be attached`);
  }
}

/** Maps a `files` row to the plain type the service works with (api.md, "Repository"). */
function toFileToVerify(row: {
  id: string;
  purpose: FilePurpose;
  fieldKey: string | null;
  storageKey: string;
  sizeBytes: number;
}): FileToVerify {
  return {
    id: row.id,
    purpose: row.purpose,
    fieldKey: row.fieldKey,
    storageKey: row.storageKey,
    sizeBytes: row.sizeBytes,
  };
}

@Injectable()
export class ApplicationsRepository {
  private readonly logoPublicUrl: string;

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    this.logoPublicUrl = config.getOrThrow<string>('S3_PUBLIC_URL');
  }

  /** The address the public pages show: the pasted link or the uploaded image, never its source. */
  private logoUrlOf(company: { id: string; logoUrl: string | null; logoUploadedAt: Date | null }): string | null {
    return companyLogo({
      publicUrl: this.logoPublicUrl,
      companyId: company.id,
      logoUrl: company.logoUrl,
      logoUploadedAt: company.logoUploadedAt,
    }).logoUrl;
  }

  private get companies() {
    return this.prisma.db.orm.public.Company;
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

  /**
   * A company's public branding and its open jobs, by company slug. Returns
   * null when no company has that slug (a 404 for an unknown company); a real
   * company with no open jobs returns an empty `jobs` list, not null.
   */
  async listCompanyOpenJobs(
    companySlug: string,
  ): Promise<CompanyOpenJobs | null> {
    const company = await this.companies.where({ slug: companySlug }).first();
    if (!company) return null;

    const jobs: CompanyOpenJobs['jobs'] = await this.jobs
      .where({ companyId: company.id, status: 'open' })
      .select('title', 'slug', 'description')
      .orderBy((job) => job.createdAt.desc())
      .all()
      .then((rows) =>
        rows.map((row) => ({
          title: row.title,
          slug: row.slug,
          description: row.description,
        })),
      );

    return {
      company: {
        name: company.name,
        slug: company.slug,
        logoUrl: this.logoUrlOf(company),
        brandColor: company.brandColor,
      },
      jobs,
    };
  }

  /**
   * A company's public branding by slug (no jobs, no form): the one query the
   * public layout needs to theme every page. Null when no company has the slug.
   */
  async findCompanyBranding(
    companySlug: string,
  ): Promise<CompanyOpenJobs['company'] | null> {
    const company = await this.companies
      .where({ slug: companySlug })
      .select('id', 'name', 'slug', 'logoUrl', 'logoUploadedAt', 'brandColor')
      .first();
    if (!company) return null;

    return {
      name: company.name,
      slug: company.slug,
      logoUrl: this.logoUrlOf(company),
      brandColor: company.brandColor,
    };
  }

  /** The job as applicants see it, or null unless it is open with a published form. */
  async findOpenJob(
    companySlug: string,
    jobSlug: string,
  ): Promise<OpenJob | null> {
    const company = await this.companies.where({ slug: companySlug }).first();
    if (!company) return null;

    const job = await this.jobs
      .where({ companyId: company.id, slug: jobSlug, status: 'open' })
      .include('stages')
      .first();
    if (!job) return null;

    const form = await this.formVersions
      .where({ jobId: job.id })
      .where((version) => version.publishedAt.isNotNull())
      .orderBy((version) => version.version.desc())
      .first();
    if (!form) return null;

    // The job's current Requirements: its highest version, if it ever had one.
    const latest = await this.requirementVersions
      .where({ companyId: company.id, jobId: job.id })
      .orderBy((v) => v.version.desc())
      .first();

    const stages = [...job.stages].sort((a, b) => a.position - b.position);
    const first = stages.find((stage) => stage.kind === 'normal');
    const rejected = stages.find((stage) => stage.kind === 'rejected');
    if (!first || !rejected) return null;

    return {
      company: {
        id: company.id,
        name: company.name,
        slug: company.slug,
        logoUrl: this.logoUrlOf(company),
        brandColor: company.brandColor,
      },
      job: { id: job.id, title: job.title, description: job.description },
      form: {
        id: form.id,
        fields: form.fields as FormFields,
        cvMode: form.cvMode,
      },
      screeningRules: job.screeningRules as ScreeningRule[],
      requirements: latest
        ? { version: latest.version, list: latest.requirements as Requirement[] }
        : null,
      firstStageId: first.id,
      rejectedStageId: rejected.id,
      lastApplicationAt: job.lastApplicationAt,
    };
  }

  /**
   * How many Applications the job holds, counting no further than `upTo`, whatever their status. The
   * Application limit reads it; the same query as `JobsRepository.countApplicationsUpTo` for the Edit
   * limit, which says why it reads ids under a LIMIT.
   */
  async countApplicationsUpTo(companyId: string, jobId: string, upTo: number): Promise<number> {
    const rows = await this.prisma.db.orm.public.Application.where({ companyId, jobId })
      .select('id')
      .limit(upTo)
      .all();
    return rows.length;
  }

  private get files() {
    return this.prisma.db.orm.public.File;
  }

  /** Records an upload that has been started: pending, and attached to no Application yet. */
  async createPendingFile(input: NewPendingFile): Promise<void> {
    await this.files.create({
      ...input,
      fieldKey: input.fieldKey ?? null,
      durationSeconds: input.durationSeconds ?? null,
    });
  }

  /**
   * The rows among `ids` that a submit to this job may still use: this company's and job's, pending
   * and unattached (the same conditions the attach update demands). Others are simply absent, so a
   * missing, foreign, or already-attached id looks identical to the caller.
   */
  async findFilesToVerify(
    companyId: string,
    jobId: string,
    ids: string[],
  ): Promise<FileToVerify[]> {
    if (ids.length === 0) return [];
    const rows = await this.files
      .where({ companyId, jobId, status: 'pending' })
      .where((f) => f.applicationId.isNull())
      .where((f) => f.id.in(ids))
      .all();
    return rows.map(toFileToVerify);
  }

  /**
   * Removes a file row that failed its check. Conditional like every write here: only if it is still
   * pending and unattached, so a concurrent submit that attached it first is never undone.
   */
  async deletePendingFile(
    companyId: string,
    jobId: string,
    id: string,
  ): Promise<void> {
    await this.files
      .where({ id, companyId, jobId, status: 'pending' })
      .where((f) => f.applicationId.isNull())
      .deleteAndCount();
  }

  /**
   * Creates the Application and attaches its files in one transaction. Returns 'duplicate' if this
   * person already applied to this job, and a `file_conflict` (naming the file) if a file can't be
   * attached. Nothing is saved in either case, so the files stay pending and can be sent again.
   */
  async submit(input: NewApplication): Promise<SubmitResult> {
    try {
      const applicationId = await this.prisma.db.transaction(async (tx) => {
        const candidate = await tx.orm.public.Candidate.upsert({
          create: { companyId: input.companyId, ...input.candidate },
          update: { name: input.candidate.name, phone: input.candidate.phone },
          conflictOn: ['companyId', 'email'],
        });

        const application = await tx.orm.public.Application.create({
          companyId: input.companyId,
          jobId: input.jobId,
          candidateId: candidate.id,
          // Copied per application: UNIQUE (job_id, email) and (job_id, phone) reject a repeat.
          email: input.candidate.email,
          phone: input.candidate.phone,
          formVersionId: input.formVersionId,
          stageId: input.stageId,
          status: input.status,
          answers: input.answers,
          flags: input.flags,
          screeningRejected: input.screeningRejected,
          source: input.source,
        });

        await tx.orm.public.ApplicationEvent.createAll(
          input.events.map((event) => ({
            companyId: input.companyId,
            applicationId: application.id,
            ...event,
          })),
        );

        const attachedAt = new Date();
        for (const file of input.files) {
          // Conditional update (api.md, "Concurrency"): the file must be this company's and job's,
          // match the purpose and question, be unattached and still pending. Anything else updates
          // no row, and throwing rolls the whole submit back.
          const attached = await tx.orm.public.File.where({
            id: file.id,
            companyId: input.companyId,
            jobId: input.jobId,
            purpose: file.purpose,
            status: 'pending',
          })
            .where((f) => f.applicationId.isNull())
            .where((f) =>
              file.fieldKey === null
                ? f.fieldKey.isNull()
                : f.fieldKey.eq(file.fieldKey),
            )
            // The type is the one found in the bytes at the check, replacing the declared one.
            .updateFirst({
              applicationId: application.id,
              status: 'uploaded',
              uploadedAt: attachedAt,
              mimeType: file.mimeType,
            });
          if (!attached) throw new FileConflict(file.id);
        }

        // After the attach, so a refused file rolls this back too. Nothing reads this table back
        // (ADR-0006); the UNIQUE (file_id) is the second line of defence behind the attach above.
        if (input.cvText) {
          await tx.orm.public.CvText.create({
            companyId: input.companyId,
            jobId: input.jobId,
            fileId: input.cvText.fileId,
            status: input.cvText.status,
            text: input.cvText.text,
            // A spread: an interface (CvSuggestions) has no index signature, so it is not a JsonValue.
            result: { ...input.cvText.result },
            extractorVersion: input.cvText.extractorVersion,
          });
        }

        // Last, in the same transaction (docs/db-schema.md §3.24): a refused file rolls it back too.
        // The UNIQUE (application_id) makes a second row for this Application impossible.
        if (input.requirementResult) {
          await tx.orm.public.ApplicationRequirementResult.create({
            companyId: input.companyId,
            jobId: input.jobId,
            applicationId: application.id,
            version: input.requirementResult.version,
            // A spread: RequirementMatches is a Record of interfaces-by-shape, not yet a JsonValue.
            results: { ...input.requirementResult.results },
            missedMustHave: input.requirementResult.missedMustHave,
            mustHavesMatched: input.requirementResult.mustHavesMatched,
            niceToHavesMatched: input.requirementResult.niceToHavesMatched,
          });
        }

        // Layer 3 (docs/db-schema.md §3.27): the pending or not-scored row. Written here, not by the
        // embedding-match repository, because it must share this transaction. Scoring later replaces it
        // (`EmbeddingMatchRepository.saveScore`, one row by UNIQUE (application_id)).
        if (input.matchScore) {
          await tx.orm.public.ApplicationMatchScore.create({
            companyId: input.companyId,
            jobId: input.jobId,
            applicationId: application.id,
            requirementsVersion: input.matchScore.requirementsVersion,
            status: input.matchScore.status,
            reason: input.matchScore.status === 'not_scored' ? input.matchScore.reason : null,
          });
        }
        // Last, so the Job row stays locked as briefly as possible. The condition is checked again
        // here: of two applicants who both read an old date, only the first one moves it.
        if (input.refreshLastApplicationAt) {
          const cutoff = lastApplicationStaleBefore(application.submittedAt);
          await tx.orm.public.Job.where({ id: input.jobId, companyId: input.companyId })
            .where((job, { fns }) =>
              fns.or(job.lastApplicationAt.isNull(), job.lastApplicationAt.lt(cutoff)),
            )
            // No row is fine: someone else has just moved it.
            .updateFirst({ lastApplicationAt: application.submittedAt });
        }
        return application.id;
      });
      return { status: 'created', applicationId };
    } catch (error) {
      if (error instanceof FileConflict) {
        return { status: 'file_conflict', fileId: error.fileId };
      }
      if (isUniqueViolation(error)) {
        return 'duplicate';
      }
      throw error;
    }
  }
}
