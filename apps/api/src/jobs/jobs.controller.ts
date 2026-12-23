import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards, HttpCode } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { Membership } from '../companies/company.js';
import { CompanyMemberGuard } from '../companies/company-member.guard.js';
import { CurrentMembership } from '../companies/current-membership.decorator.js';
import type { User } from '../users/user.js';
import { createJobSchema, type CreateJobDto } from './dto/create-job.dto.js';
import {
  saveHighlightedQuestionsSchema,
  type SaveHighlightedQuestionsDto,
} from './dto/save-highlighted-questions.dto.js';
import {
  saveRatingCriteriaSchema,
  type SaveRatingCriteriaDto,
} from './dto/save-rating-criteria.dto.js';
import {
  saveRequirementsSchema,
  type SaveRequirementsDto,
} from './dto/save-requirements.dto.js';
import {
  saveScreeningRulesSchema,
  type SaveScreeningRulesDto,
} from './dto/save-screening-rules.dto.js';
import { updateJobSchema, type UpdateJobDto } from './dto/update-job.dto.js';
import { JobsService } from './jobs.service.js';
import { Can } from '@nestjs/authorization';

@Controller('companies/:companySlug/jobs')
@UseGuards(CompanyMemberGuard)
export class JobsController {
  constructor(private readonly jobs: JobsService) { }

  @Post()
  @Can.Anyone()
  create(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Body({ schema: createJobSchema }) dto: CreateJobDto,
  ) {
    return this.jobs.create(user, membership, dto);
  }

  @Get()
  @Can.Anyone()
  list(@CurrentMembership() membership: Membership) {
    return this.jobs.list(membership);
  }

  @Get(':jobSlug')
  @Can.Anyone()
  get(@CurrentMembership() membership: Membership, @Param('jobSlug') jobSlug: string) {
    return this.jobs.getDetail(membership, jobSlug);
  }

  @Patch(':jobSlug')
  @Can.Anyone()
  update(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
    @Body({ schema: updateJobSchema }) dto: UpdateJobDto,
  ) {
    return this.jobs.update(user, membership, jobSlug, dto);
  }

  @Put(':jobSlug/highlighted-questions')
  @Can.Anyone()
  saveHighlightedQuestions(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
    @Body({ schema: saveHighlightedQuestionsSchema }) dto: SaveHighlightedQuestionsDto,
  ) {
    return this.jobs.saveHighlightedQuestions(user, membership, jobSlug, dto);
  }

  @Put(':jobSlug/rating-criteria')
  @Can.Anyone()
  saveRatingCriteria(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
    @Body({ schema: saveRatingCriteriaSchema }) dto: SaveRatingCriteriaDto,
  ) {
    return this.jobs.saveRatingCriteria(user, membership, jobSlug, dto);
  }

  @Put(':jobSlug/screening-rules')
  @Can.Anyone()
  saveScreeningRules(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
    @Body({ schema: saveScreeningRulesSchema }) dto: SaveScreeningRulesDto,
  ) {
    return this.jobs.saveScreeningRules(user, membership, jobSlug, dto);
  }

  @Put(':jobSlug/requirements')
  @Can.Anyone()
  saveRequirements(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
    @Body({ schema: saveRequirementsSchema }) dto: SaveRequirementsDto,
  ) {
    return this.jobs.saveRequirements(user, membership, jobSlug, dto);
  }

  @Post(':jobSlug/open')
  @Can.Anyone()
  @HttpCode(200)
  open(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
  ) {
    return this.jobs.open(user, membership, jobSlug);
  }

  @Post(':jobSlug/close')
  @Can.Anyone()
  @HttpCode(200)
  close(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
  ) {
    return this.jobs.close(user, membership, jobSlug);
  }

}