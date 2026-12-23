import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  companyLogoKey,
  isLogoContentType,
  LOGO_MAX_UPLOAD_BYTES,
  LOGO_REFUSED_MESSAGE,
  RESERVED_COMPANY_SLUGS,
} from '@repo/shared';
import { isUniqueViolation } from '../common/db-errors.js';
import { slugify } from '../common/slugify.js';
import { CompaniesRepository } from './companies.repository.js';
import type { CompanyWithRole, Company, UploadedLogo } from './company.js';
import type { CreateCompanyDto } from './dto/create-company.dto.js';
import { AuthorizationService } from '@nestjs/authorization';
import type { UpdateCompanyDto } from './dto/update-company.dto.js';
import type { User } from '../users/user.js';
import { CompanyPolicy } from './company.policy.js';
import type { Membership } from './company.js';
import { StorageService } from '../storage/storage.service.js';
import { sniffFileType } from '../storage/file-sniff.js';

@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name);

  constructor(
    private readonly companies: CompaniesRepository,
    private readonly authorization: AuthorizationService,
    private readonly storage: StorageService,
  ) { }

  async create(userId: string, CreateCompanyDto: CreateCompanyDto): Promise<CompanyWithRole> {
    const slug = await this.availableSlug(CreateCompanyDto.name);
    try {
      const company = await this.companies.createWithOwner({ name: CreateCompanyDto.name, slug, ownerId: userId });
      return { ...company, role: 'owner' };
    } catch (error) {
      // Someone took the slug between the check and the insert (same handling as JobsService.create).
      if (isUniqueViolation(error)) {
        throw new ConflictException('A company with this address was just created. Try again.');
      }
      throw error;
    }
  }

  listForUser(userId: string): Promise<CompanyWithRole[]> {
    return this.companies.findAllForUser(userId);
  }

  async findBySlug(slug: string): Promise<Company | null> {
    const company = await this.companies.findBySlug(slug);
    if (!company) {
      return null;
    }
    return company;
  }

  async update(user: User, membership: Membership, changes: UpdateCompanyDto): Promise<Company | null> {
    await this.authorization.authorize(CompanyPolicy, 'update', user, membership);
    // Nothing to change: answer with the company as it is (the ORM's update({})
    // returns no row, which would otherwise become an empty 200).
    if (Object.keys(changes).length === 0) {
      return membership.company;
    }
    // Setting or removing a link also ends an upload; leaving `logoUrl` out keeps it.
    if (changes.logoUrl === undefined) {
      return this.companies.update(membership.company.id, changes);
    }
    const company = await this.companies.update(membership.company.id, { ...changes, logoUploadedAt: null });
    // After the row no longer points at it, so a failed update never leaves a broken logo.
    if (company && membership.company.logoSource === 'upload') {
      await this.deleteLogoObject(company.id);
    }
    return company;
  }

  /**
   * Makes an uploaded image the company's logo, replacing a link or an earlier upload. The bytes
   * alone decide the type: the browser's declared type and the file name are ignored.
   */
  async uploadLogo(user: User, membership: Membership, file: UploadedLogo | undefined): Promise<Company> {
    await this.authorization.authorize(CompanyPolicy, 'update', user, membership);
    const contentType = file && file.size <= LOGO_MAX_UPLOAD_BYTES ? await sniffFileType(file.buffer) : null;
    if (!file || !contentType || !isLogoContentType(contentType)) {
      throw new BadRequestException({ message: LOGO_REFUSED_MESSAGE, errors: [{ path: 'logo', message: LOGO_REFUSED_MESSAGE }] });
    }
    const { id } = membership.company;
    // Object first: if the write fails, the company is left as it was.
    await this.storage.putPublicObject(companyLogoKey(id), file.buffer, contentType);
    const company = await this.companies.update(id, { logoUploadedAt: new Date(), logoUrl: null });
    if (!company) throw new NotFoundException();
    return company;
  }

  /** A leftover object is only unused bytes, so a failed delete is logged and the request goes on. */
  private async deleteLogoObject(companyId: string): Promise<void> {
    try {
      await this.storage.deletePublicObject(companyLogoKey(companyId));
    } catch (error) {
      this.logger.error(`Could not delete the logo object of company ${companyId}`, error);
    }
  }

  private async availableSlug(name: string): Promise<string> {
    // 30 + "-xxxx" stays within the 40-character limit of companies_slug_format.
    const base = slugify(name, 30, 'company');

    // Reserved slugs would clash with the web app's own routes (see RESERVED_COMPANY_SLUGS).
    return RESERVED_COMPANY_SLUGS.has(base) || (await this.companies.slugExists(base))
      ? `${base}-${randomBytes(2).toString('hex')}`
      : base;
  }
}