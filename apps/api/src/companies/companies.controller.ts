import { Controller, Get, Post, Body } from '@nestjs/common';
import { CompaniesService } from './companies.service.js';
import { createCompanySchema, type CreateCompanyDto } from './dto/create-company.dto.js';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { User } from '../users/user.js';
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) { }

  @Post()
  @Can.Anyone()
  create(@CurrentUser() user: User, @Body({ schema: createCompanySchema }) createCompanyDto: CreateCompanyDto) {
    return this.companiesService.create(user, createCompanyDto);
  }

  @Get()
  @Can.Anyone()
  list(@CurrentUser('id') userId: string) {
    return this.companiesService.listForUser(userId);
  }

}
