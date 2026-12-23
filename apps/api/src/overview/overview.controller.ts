import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import type { Membership } from '../companies/company.js';
import { CompanyMemberGuard } from '../companies/company-member.guard.js';
import { CurrentMembership } from '../companies/current-membership.decorator.js';
import { OverviewService } from './overview.service.js';

@Controller('companies/:companySlug/overview')
@UseGuards(CompanyMemberGuard)
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  @Can.Anyone()
  get(@CurrentMembership() membership: Membership) {
    return this.overview.get(membership);
  }

  /** "Mark all as seen", for the signed-in Member only. */
  @Post('seen-all')
  @Can.Anyone()
  @HttpCode(204)
  markAllSeen(@CurrentMembership() membership: Membership) {
    return this.overview.markAllSeen(membership);
  }
}
