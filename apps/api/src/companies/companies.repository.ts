import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { companyLogo } from '@repo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CallerMembership, Company, CompanyWithRole, MemberRole } from './company.js';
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

  /**
   * How many Companies exist, counting no further than `upTo`. It selects ids under a LIMIT instead of
   * `count(*)`, as `countApplicationsUpTo` (`common/application-counts.ts`) does.
   */
  async countUpTo(upTo: number): Promise<number> {
    const rows = await this.companies.select('id').limit(upTo).all();
    return rows.length;
  }

  /** Whether the User is the Owner of any Company. */
  async ownsCompany(userId: string): Promise<boolean> {
    return (await this.memberships.where({ userId, role: 'owner' }).first()) !== null;
  }

  /**
   * Null when the User owns a Company already, also one that another request of theirs is creating
   * now: the lock on their row makes the second request wait here until the first has committed, and
   * its next statement then sees that Company. No unique index does this, because Owners of several
   * from before the Beta keep them. `forNoKeyUpdate`, not `forUpdate`, which would also hold up the
   * foreign-key check of every row that names this User (Prisma's `queries-postgres.md`, pitfall 13).
   */
  async createWithOwner(input: { name: string; slug: string; ownerId: string }): Promise<Company | null> {
    return this.prisma.db.transaction(async (tx) => {
      await tx.orm.public.User.select('id').where({ id: input.ownerId }).forNoKeyUpdate().first();
      const owned = await tx.orm.public.Membership.where({ userId: input.ownerId, role: 'owner' }).first();
      if (owned) return null;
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

  /**
   * The company and the user's membership of it, in one statement. Null when there is no such
   * company or the user is not a member, which CompanyMemberGuard answers alike.
   */
  async findMembership(userId: string, companySlug: string): Promise<CallerMembership | null> {
    const company = await this.companies
      .where({ slug: companySlug })
      .include('memberships', (memberships) =>
        memberships.where({ userId }).select('id', 'role', 'applicationsSeenBefore'),
      )
      .first();
    // At most one: UNIQUE (user_id, company_id).
    const row = company?.memberships[0];
    if (!company || !row) return null;
    return {
      id: row.id,
      userId,
      role: row.role as MemberRole,
      applicationsSeenBefore: row.applicationsSeenBefore,
      company: this.toCompany(company),
    };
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
