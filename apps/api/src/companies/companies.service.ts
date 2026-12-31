import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  COMPANY_ADDRESS_TAKEN_CODE,
  COMPANY_CREATION_REFUSALS,
  companyLogoKey,
  isLogoContentType,
  LOGO_MAX_UPLOAD_BYTES,
  LOGO_REFUSED_MESSAGE,
  RESERVED_COMPANY_SLUGS,
  type CompanyAddress,
  type CompanyCreation,
  type CompanyCreationRefusal,
} from '@repo/shared';
import { isUniqueViolation } from '../common/db-errors.js';
import { slugify } from '../common/slugify.js';
import { CompaniesRepository } from './companies.repository.js';
import type { CompanyWithRole, Company, UploadedLogo } from './company.js';
import type { CreateCompanyDto } from './dto/create-company.dto.js';
import { AuthorizationService } from '@nestjs/authorization';
import { ConfigService } from '@nestjs/config';
import type { UpdateCompanyDto } from './dto/update-company.dto.js';
import type { User } from '../users/user.js';
import { CompanyPolicy } from './company.policy.js';
import type { Membership } from './company.js';
import { StorageService } from '../storage/storage.service.js';
import { sniffFileType } from '../storage/file-sniff.js';
import { WaitingListRepository } from './waiting-list/waiting-list.repository.js';

@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name);

  constructor(
    private readonly companies: CompaniesRepository,
    private readonly authorization: AuthorizationService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
    private readonly waitingList: WaitingListRepository,
  ) { }

  /** What the web app asks before it shows the form: may the User create a Company, and are they on the Waiting list. */
  async creation(user: User): Promise<CompanyCreation> {
    const [refusal, onWaitingList] = await Promise.all([this.creationRefusal(user), this.waitingList.has(user.id)]);
    return { refusal, onWaitingList };
  }

  /**
   * Why the User may not create a Company: the first reason that applies, or null when they may.
   * `create` asks this too, so what the web app shows before the form is what the API then decides.
   * Someone let in from the Waiting list has a place however many Companies exist. Using it marks
   * nothing: being an Owner is what stops a second one.
   */
  async creationRefusal(user: User): Promise<CompanyCreationRefusal | null> {
    if (await this.companies.ownsCompany(user.id)) return 'already_owner';
    if (!user.emailVerified) return 'email_not_verified';
    if ((await this.isBetaFull()) && !(await this.waitingList.isLetIn(user.id))) return 'beta_full';
    return null;
  }

  /**
   * Whether as many Companies exist as MAX_COMPANIES allows; never without that setting. No lock
   * joins this to the insert in `create`, so when several people create one at the same moment, the
   * number can go over by one or two. That is accepted (.scratch/beta/spec.md, "Creating a Company"):
   * a lock would make every new Company wait for the others.
   */
  private async isBetaFull(): Promise<boolean> {
    const limit = this.config.get<number>('MAX_COMPANIES');
    return limit !== undefined && (await this.companies.countUpTo(limit)) >= limit;
  }

  /** The address to show before the User confirms. It reserves nothing: `create` finds out if it is still free. */
  async addressFor(name: string): Promise<CompanyAddress> {
    return { slug: await this.availableSlug(name) };
  }

  async create(user: User, CreateCompanyDto: CreateCompanyDto): Promise<CompanyWithRole> {
    const refusal = await this.creationRefusal(user);
    if (refusal) throw creationRefused(refusal);
    // An address that was sent is the one the User saw, so it is used as it is or refused.
    const slug = CreateCompanyDto.slug ?? (await this.availableSlug(CreateCompanyDto.name));
    try {
      const company = await this.companies.createWithOwner({ name: CreateCompanyDto.name, slug, ownerId: user.id });
      // Another request of theirs created one since the check above.
      if (!company) throw creationRefused('already_owner');
      return { ...company, role: 'owner' };
    } catch (error) {
      // Someone took the slug since it was found free (same handling as JobsService.create).
      if (isUniqueViolation(error)) {
        throw new ConflictException('A company with this address was just created. Try again.', {
          errorCode: COMPANY_ADDRESS_TAKEN_CODE,
        });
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

/** The refusal with its code, which the web app matches on. */
export function creationRefused(refusal: CompanyCreationRefusal): ConflictException | ForbiddenException {
  const Refusal = refusal === 'email_not_verified' ? ForbiddenException : ConflictException;
  return new Refusal(COMPANY_CREATION_REFUSALS[refusal], { errorCode: refusal });
}
