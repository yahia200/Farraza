import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { CompanyAddress, CompanyCreation } from '@repo/shared';
import type { User } from '../users/user.js';
import { CompaniesService } from './companies.service.js';
import { companyAddressQuerySchema, type CompanyAddressQueryDto } from './dto/company-address-query.dto.js';

/** Not under `companies/`: the next segment there is a Company's slug, and "creation" can be one. */
@Controller('company-creation')
export class CompanyCreationController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Get()
  @Can.Anyone()
  get(@CurrentUser() user: User): Promise<CompanyCreation> {
    return this.companiesService.creation(user);
  }

  @Get('address')
  @Can.Anyone()
  address(@Query({ schema: companyAddressQuerySchema }) { name }: CompanyAddressQueryDto): Promise<CompanyAddress> {
    return this.companiesService.addressFor(name);
  }
}
