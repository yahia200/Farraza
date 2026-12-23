import { Body, Controller, Get, Patch, Put, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { LOGO_MAX_UPLOAD_BYTES } from '@repo/shared';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import { CompaniesService } from './companies.service.js';
import type { Membership, UploadedLogo } from './company.js';
import { CompanyMemberGuard } from './company-member.guard.js';
import { CurrentMembership } from './current-membership.decorator.js';
import { updateCompanySchema, type UpdateCompanyDto } from './dto/update-company.dto.js';
import { Can } from '@nestjs/authorization';

@Controller('companies/:companySlug')
@UseGuards(CompanyMemberGuard)
export class CompanyController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Get()
  @Can.Anyone()
  get(@CurrentMembership() membership: Membership) {
    return { ...membership.company, role: membership.role };
  }

  @Patch()
  @Can.Anyone()
  update(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @Body({ schema: updateCompanySchema }) changes: UpdateCompanyDto,
  ) {
    return this.companiesService.update(user, membership, changes);
  }

  /**
   * One multipart field, `file`, held in memory (multer's default without `dest` or `storage`).
   * A file over the cap is a 413 from multer before the service runs; no text fields or second
   * file are read at all. Docs:
   * apps/api/node_modules/@nestjs/platform-express/multer/interfaces/multer-options.interface.d.ts.
   */
  @Put('logo')
  @Can.Anyone()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: LOGO_MAX_UPLOAD_BYTES, files: 1, fields: 0 } }))
  uploadLogo(
    @CurrentUser() user: User,
    @CurrentMembership() membership: Membership,
    @UploadedFile() file: UploadedLogo | undefined,
  ) {
    return this.companiesService.uploadLogo(user, membership, file);
  }
}
