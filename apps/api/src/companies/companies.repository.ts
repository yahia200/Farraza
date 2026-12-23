import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { companyLogo } from '@repo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Company, CompanyWithRole, MemberRole, Membership } from './company.js';
import { isUniqueViolation } from '../common/db-errors.js';

@Injectable()
export class CompaniesRepository {
  private readonly logoPublicUrl: string;

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    this.logoPublicUrl = config.getOrThrow<string>('S3_PUBLIC_URL');
  }

  private get companies() {
    return this.prisma.db.orm.public.Company;
  }
  private get memberships() {
    return this.prisma.db.orm.public.Membership;
  }

  async slugExists(slug: string): Promise<boolean> {
    const row = await this.companies.where({ slug }).first();
    return row !== null;
  }

  async findBySlug(slug: string): Promise<Company | null> {
    const row = await this.companies.where({ slug }).first();
    return row ? this.toCompany(row) : null;
  }

  async createWithOwner(input: { name: string; slug: string; ownerId: string }): Promise<Company> {
    return this.prisma.db.transaction(async (tx) => {
      const row = await tx.orm.public.Company.create({
        name: input.name,
        slug: input.slug,
      });
      await tx.orm.public.Membership.create({
        userId: input.ownerId,
        companyId: row.id,
        role: 'owner',
      });
      return this.toCompany(row);
    });
  }

  async findAllForUser(userId: string): Promise<CompanyWithRole[]> {
    const rows = await this.memberships
      .where({ userId })
      .include('company')
      .all();

    return rows.map((row) => ({
      ...this.toCompany(row.company),
      role: row.role,
    }));
  }

  async findMembership(userId: string, companySlug: string): Promise<Membership | null> {
    const company = await this.companies.where({ slug: companySlug }).first();
    if (!company) return null;

    const row = await this.memberships
      .where({ userId, companyId: company.id })
      .first();

    return row ? { userId, role: row.role as MemberRole, company: this.toCompany(company) } : null;
  }

  /**
   * Keys left out stay as they are; `null` clears a value. `logoUrl` and `logoUploadedAt` can't
   * both be set (CHECK companies_logo_one_source), so a caller setting one clears the other.
   */
  async update(
    id: string,
    changes: { name?: string; logoUrl?: string | null; logoUploadedAt?: Date | null; brandColor?: string | null },
  ): Promise<Company | null> {
    const row = await this.companies.where({ id }).updateFirst(changes);
    return row ? this.toCompany(row) : null;
  }

  async addMember(companyId: string, userId: string, role: MemberRole): Promise<boolean> {
    try {
      await this.memberships.create({ companyId, userId, role });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) {
        return false;
      }
      throw error;
    }
  }


  private toCompany(row: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    logoUploadedAt: Date | null;
    brandColor: string | null;
  }): Company {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      ...companyLogo({
        publicUrl: this.logoPublicUrl,
        companyId: row.id,
        logoUrl: row.logoUrl,
        logoUploadedAt: row.logoUploadedAt,
      }),
      brandColor: row.brandColor,
    };
  }
}
