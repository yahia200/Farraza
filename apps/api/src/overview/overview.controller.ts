import {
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

  /** "Show all": every New application, a page at a time. */
  @Get('new-applications')
  @Can.Anyone()
  newApplications(
    @CurrentMembership() membership: CallerMembership,
    @Query({ schema: newApplicationsQuerySchema })
    { after, sort }: NewApplicationsQueryDto,
  ) {
    return this.overview.newApplications(membership, after, sort);
  }

  /** "Mark all as seen", for the signed-in Member only. */
  @Post('seen-all')
  @Can.Anyone()
  @HttpCode(204)
  markAllSeen(@CurrentMembership() membership: Membership) {
    return this.overview.markAllSeen(membership);
  }
}
