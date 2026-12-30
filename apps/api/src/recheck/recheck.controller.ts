import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { Membership } from '../companies/company.js';
import { CompanyMemberGuard } from '../companies/company-member.guard.js';
import { CurrentMembership } from '../companies/current-membership.decorator.js';
import type { User } from '../users/user.js';
import { recheckBatchSchema, type RecheckBatchDto } from './dto/recheck-batch.dto.js';
import { RecheckService } from './recheck.service.js';
import { Can } from '@nestjs/authorization';

@Controller('companies/:companySlug/jobs/:jobSlug/recheck')
@UseGuards(CompanyMemberGuard)
export class RecheckController {
  constructor(private readonly recheck: RecheckService) {}

  /** `{ count, paused }`: what a Re-check would work on now, and whether scoring is paused. */
  @Get()
  @Can.Anyone()
  count(@CurrentMembership() membership: Membership, @Param('jobSlug') jobSlug: string) {
    return this.recheck.count(membership, jobSlug);
  }

  /** Does one batch of a Re-check and says where the next one continues, or that the run is done. */
  @Post()
  @Can.Anyone()
  @HttpCode(200)
  batch(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
    @Body({ schema: recheckBatchSchema }) dto: RecheckBatchDto,
  ) {
    return this.recheck.batch(user, membership, jobSlug, dto);
  }
}
