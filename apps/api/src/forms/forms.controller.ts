import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { Membership } from '../companies/company.js';
import { CompanyMemberGuard } from '../companies/company-member.guard.js';
import { CurrentMembership } from '../companies/current-membership.decorator.js';
import type { User } from '../users/user.js';
import { saveFormSchema, type SaveFormDto } from './dto/save-form.dto.js';
import { FormsService } from './forms.service.js';
import { Can } from '@nestjs/authorization';

@Controller('companies/:companySlug/jobs/:jobSlug/form')
@UseGuards(CompanyMemberGuard)
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Get()
  @Can.Anyone()
  get(@CurrentMembership() membership: Membership, @Param('jobSlug') jobSlug: string) {
    return this.forms.get(membership, jobSlug);
  }

  @Put()
  @Can.Anyone()
  save(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
    @Body({ schema: saveFormSchema }) dto: SaveFormDto,
  ) {
    return this.forms.saveDraft(user, membership, jobSlug, dto);
  }

  @Post('publish')
  @Can.Anyone()
  @HttpCode(200)
  publish(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Param('jobSlug') jobSlug: string,
  ) {
    return this.forms.publish(user, membership, jobSlug);
  }
}