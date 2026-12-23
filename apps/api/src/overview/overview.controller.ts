import { Controller, Get, UseGuards } from '@nestjs/common';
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
}
