import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import {
  APPLICATION_LIMIT,
  checkHighlightKeys,
  parseScreeningRules,
  REQUIREMENT_EDIT_LIMIT,
  type Requirement,
  type ScreeningRule,
} from '@repo/shared';
import { isDeepStrictEqual } from 'node:util';
import { randomBytes } from 'node:crypto';
import { slugify } from '../common/slugify.js';
import type { Membership } from '../companies/company.js';
import type { User } from '../users/user.js';
import { FormsRepository } from '../forms/forms.repository.js';
import type { CreateJobDto } from './dto/create-job.dto.js';
import type { SaveHighlightedQuestionsDto } from './dto/save-highlighted-questions.dto.js';
import type { SaveRatingCriteriaDto } from './dto/save-rating-criteria.dto.js';
import type { SaveRequirementsDto } from './dto/save-requirements.dto.js';
import type { SaveScreeningRulesDto } from './dto/save-screening-rules.dto.js';
import type { UpdateJobDto } from './dto/update-job.dto.js';
import type { Job, JobDetail, JobWithRequirements, JobWithStages, ListedJob } from './job.js';
import { JobPolicy } from './job.policy.js';
import { JobsRepository } from './jobs.repository.js';
import { isUniqueViolation } from '../common/db-errors.js';

@Injectable()
export class JobsService {
  constructor(
    private readonly jobs: JobsRepository,
    private readonly forms: FormsRepository,
    private readonly authorization: AuthorizationService,
  ) { }

  async create(user: User, membership: Membership, dto: CreateJobDto): Promise<JobWithRequirements> {
    await this.authorization.authorize(JobPolicy, 'create', user, membership);

    const companyId = membership.company.id;
    const slug = await this.availableSlug(companyId, dto.title);

    try {
      return await this.jobs.createWithStages({
        companyId,
        title: dto.title,
        slug,
        description: dto.description ?? null,
        createdById: user.id,
      });
    } catch (error) {
        if (isUniqueViolation(error)) {
        throw new ConflictException('A job with this address was just created. Try again.');
      }
      throw error;
    }
  }

  async list(membership: Membership): Promise<ListedJob[]> {
    const companyId = membership.company.id;
    const jobs = await this.jobs.findAllForCompany(companyId);
    // Only an open Job can be full.
    const openIds = jobs.filter((job) => job.status === 'open').map((job) => job.id);
    const full = await this.jobs.findJobIdsHolding(companyId, openIds, APPLICATION_LIMIT);
    return jobs.map((job) => ({ ...job, full: full.has(job.id) }));
  }

  async get(membership: Membership, jobSlug: string): Promise<JobWithStages> {
    const job = await this.jobs.findBySlug(membership.company.id, jobSlug);
    if (!job) {
      throw new NotFoundException();
    }
    return job;
  }

  /**
   * `get` plus the Job's current Requirements. A separate method because `get` is the lookup a
   * dozen other services share, and most have no use for the extra query.
   */
  async getWithRequirements(membership: Membership, jobSlug: string): Promise<JobWithRequirements> {
    const job = await this.get(membership, jobSlug);
    const latest = await this.jobs.findLatestRequirementVersion(job.id);
    return {
      ...job,
      requirements: latest?.requirements ?? [],
      requirementsVersion: latest?.version ?? 0,
    };
  }

  /** The manager-facing Job payload: `getWithRequirements` plus both limits, from one count. */
  async getDetail(membership: Membership, jobSlug: string): Promise<JobDetail> {
    const job = await this.getWithRequirements(membership, jobSlug);
    const applicationCount = await this.jobs.countApplicationsUpTo(
      membership.company.id,
      job.id,
      Math.max(APPLICATION_LIMIT, REQUIREMENT_EDIT_LIMIT),
    );
    return {
      ...job,
      full: job.status === 'open' && applicationCount >= APPLICATION_LIMIT,
      applicationCount,
      requirementsLocked: applicationCount >= REQUIREMENT_EDIT_LIMIT,
    };
  }

  private async requirementsLocked(membership: Membership, job: JobWithStages): Promise<boolean> {
    const held = await this.jobs.countApplicationsUpTo(
      membership.company.id,
      job.id,
      REQUIREMENT_EDIT_LIMIT,
    );
    return held >= REQUIREMENT_EDIT_LIMIT;
  }

  async update(
    user: User,
    membership: Membership,
    jobSlug: string,
    dto: UpdateJobDto,
  ): Promise<Job> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);

    const job = await this.get(membership, jobSlug);
    const updated = await this.jobs.update(job.id, dto);
    if (!updated) {
      throw new NotFoundException();
    }
    return updated;
  }

  async saveHighlightedQuestions(
    user: User,
    membership: Membership,
    jobSlug: string,
    dto: SaveHighlightedQuestionsDto,
  ): Promise<{ keys: string[] }> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);

    const job = await this.get(membership, jobSlug);
    const form = await this.forms.findLatestPublished(job.id);
    if (!form) {
      throw new ConflictException('Publish the application form first.');
    }
    // The body schema already capped the list and refused repeats; this compares it with the form.
    const checked = checkHighlightKeys(dto.keys, form.fields);
    if (!checked.ok) {
      throw new BadRequestException({
        message: 'Some questions can’t be shown in the list.',
        // The shared check reports `<index>` (relative to the list); the body schema's errors from
        // the validation pipe are `keys.<index>`, so prefix these to give one path shape per route.
        errors: checked.errors.map((error) => ({ ...error, path: `keys.${error.path}` })),
      });
    }

    const saved = await this.jobs.replaceHighlightedQuestionKeys(job.id, checked.keys);
    if (!saved) {
      throw new NotFoundException();
    }
    return { keys: saved.highlightedQuestionKeys };
  }

  /**
   * Replaces the Job's rating Criteria. Any Job status is allowed and no form is needed: the catalog
   * is fixed, and the body schema (`saveRatingCriteriaSchema`) already refused unknown keys, more
   * than `RATING_CRITERIA_LIMIT` and repeats before this runs, so there is nothing left to check.
   */
  async saveRatingCriteria(
    user: User,
    membership: Membership,
    jobSlug: string,
    dto: SaveRatingCriteriaDto,
  ): Promise<{ keys: string[] }> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);

    const job = await this.get(membership, jobSlug);
    const saved = await this.jobs.replaceRatingCriteria(job.id, dto.keys);
    if (!saved) {
      throw new NotFoundException();
    }
    return { keys: saved.ratingCriteria };
  }

  /**
   * Replaces the Job's Screening rules. Any Job status is allowed. The body schema only checked that
   * `rules` is an array within the cap; each rule is validated here against the latest published
   * form (`parseScreeningRules`). A Job with no published form has no questions, so only an empty
   * list passes: every rule's question is unknown, which is a 400 (not the 409 Highlighted questions
   * answers), because clearing the list must keep working.
   */
  async saveScreeningRules(
    user: User,
    membership: Membership,
    jobSlug: string,
    dto: SaveScreeningRulesDto,
  ): Promise<{ rules: ScreeningRule[] }> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);

    const job = await this.get(membership, jobSlug);
    const form = await this.forms.findLatestPublished(job.id);
    const checked = parseScreeningRules(dto.rules, form?.fields ?? []);
    if (!checked.ok) {
      throw new BadRequestException({
        message: 'Some screening rules can’t be saved.',
        // The shared check reports `<index>.<path>` relative to the list, while the validation
        // pipe's errors are `rules`; prefix so every 400 on this route is a path into the body.
        errors: checked.errors.map((error) => ({ ...error, path: `rules.${error.path}` })),
      });
    }

    const saved = await this.jobs.replaceScreeningRules(job.id, checked.rules);
    if (!saved) {
      throw new NotFoundException();
    }
    return { rules: saved.screeningRules };
  }

  /**
   * Saves the Job's Requirements as a new immutable version when the list differs from the current
   * one, and does nothing otherwise (order counts: it is the display order). Any Job status. The body
   * schema (`saveRequirementsSchema`) already validated every item, so there is nothing left to
   * parse. A Job with no version reads as `[]`, so saving `[]` on it is a no-op (version `0`); once
   * there is a version, `[]` is a real change and makes an empty version. Two saves racing for the
   * same number lose with a 409 (UNIQUE (job_id, version)), not silently overwritten.
   *
   * The Edit limit comes first: a Job holding `REQUIREMENT_EDIT_LIMIT` or more Applications (any
   * status) refuses every save, an unchanged list included, with a 409 and nothing written. The
   * count and the insert are not one transaction, so a save racing the 100th submit can still land;
   * the limit bounds cost, it is not a security boundary.
   */
  async saveRequirements(
    user: User,
    membership: Membership,
    jobSlug: string,
    dto: SaveRequirementsDto,
  ): Promise<{ requirements: Requirement[]; version: number }> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);

    const job = await this.getWithRequirements(membership, jobSlug);
    if (await this.requirementsLocked(membership, job)) {
      throw new ConflictException(
        `This job has ${REQUIREMENT_EDIT_LIMIT} or more applications, so its requirements can no longer be changed.`,
      );
    }
    if (isDeepStrictEqual(job.requirements, dto.requirements)) {
      return { requirements: job.requirements, version: job.requirementsVersion };
    }

    try {
      const created = await this.jobs.createRequirementVersion({
        companyId: membership.company.id,
        jobId: job.id,
        version: job.requirementsVersion + 1,
        requirements: dto.requirements,
      });
      return { requirements: created.requirements, version: created.version };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Someone else just changed the requirements. Reload and try again.');
      }
      throw error;
    }
  }

  private async availableSlug(companyId: string, title: string): Promise<string> {
    const base = slugify(title, 60, 'job');
    return (await this.jobs.slugExists(companyId, base))
      ? `${base}-${randomBytes(2).toString('hex')}`
      : base;
  }

  async open(user: User, membership: Membership, jobSlug: string): Promise<Job> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);

    const job = await this.get(membership, jobSlug);
    if (!(await this.jobs.hasPublishedForm(job.id))) {
      throw new ConflictException('Publish the application form before opening this job.');
    }

    const opened = await this.jobs.open(job.id, new Date());
    if (!opened) {
      throw new ConflictException('This job is already open.');
    }
    return opened;
  }

  async close(user: User, membership: Membership, jobSlug: string): Promise<Job> {
    await this.authorization.authorize(JobPolicy, 'update', user, membership);

    const job = await this.get(membership, jobSlug);
    const closed = await this.jobs.close(job.id, new Date());
    if (!closed) {
      throw new ConflictException('Only open jobs can be closed.');
    }
    return closed;
  }

}