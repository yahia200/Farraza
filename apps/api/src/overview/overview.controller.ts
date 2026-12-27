import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import type { CallerMembership, Membership } from '../companies/company.js';
import { CompanyMemberGuard } from '../companies/company-member.guard.js';
import { CurrentMembership } from '../companies/current-membership.decorator.js';
import {
  finishReviewSchema,
  type FinishReviewDto,
} from './dto/finish-review.dto.js';
import {
  newApplicationsQuerySchema,
  type NewApplicationsQueryDto,
} from './dto/new-applications-query.dto.js';
import { OverviewService } from './overview.service.js';

@Controller('companies/:companySlug/overview')
@UseGuards(CompanyMemberGuard)
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  @Can.Anyone()
  get(@CurrentMembership() membership: CallerMembership) {
    return this.overview.get(membership);
  }

  /** The two Application lists alone, for when a review ends or the overview is shown again. */
  @Get('applications')
  @Can.Anyone()
  applications(@CurrentMembership() membership: CallerMembership) {
    return this.overview.applications(membership);
  }

  /** The New applications after the last one listed. */
  @Get('new-applications')
  @Can.Anyone()
  newApplications(
    @CurrentMembership() membership: CallerMembership,
    @Query({ schema: newApplicationsQuerySchema })
    query: NewApplicationsQueryDto,
  ) {
    return this.overview.newApplications(membership, query);
  }

  /** Who applied during the review; with nobody left, the Member's mark moves forward. */
  @Post('finish-review')
  @Can.Anyone()
  @HttpCode(200)
  finishReview(
    @CurrentMembership() membership: CallerMembership,
    @Body({ schema: finishReviewSchema }) { newestId }: FinishReviewDto,
  ) {
    return this.overview.finishReview(membership, newestId);
  }

  /** "Mark all as seen", for the signed-in Member only. */
  @Post('seen-all')
  @Can.Anyone()
  @HttpCode(204)
  markAllSeen(@CurrentMembership() membership: Membership) {
    return this.overview.markAllSeen(membership);
  }
}
