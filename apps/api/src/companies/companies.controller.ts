import { Controller, Get, Post, Body } from '@nestjs/common';
import { CompaniesService } from './companies.service.js';
import { createCompanySchema, type CreateCompanyDto } from './dto/create-company.dto.js';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) { }

  @Post()
  @Can.Anyone()
  create(@CurrentUser('id') userId: string, @Body({ schema: createCompanySchema }) createCompanyDto: CreateCompanyDto) {
    return this.companiesService.create(userId, createCompanyDto);
  }

  @Get()
  @Can.Anyone()
  list(@CurrentUser('id') userId: string) {
    return this.companiesService.listForUser(userId);
  }

}
