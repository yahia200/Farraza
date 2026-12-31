import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { recordingDb } from '../testing/recording-db.js';
import { CompaniesRepository } from './companies.repository.js';

// The lookup behind every company-scoped request (CompanyMemberGuard), which answers 404 for null.

const config = {
  getOrThrow: () => 'https://files.farraza.test/public',
} as unknown as ConfigService;

const companyRow = {
  id: 'company-1',
  name: 'Acme',
  slug: 'acme',
  logo_url: null,
  logo_uploaded_at: null,
  brand_color: null,
  created_at: '2026-01-01 00:00:00+00',
  updated_at: '2026-01-01 00:00:00+00',
};

/** The joined membership, as the database builds it. */
const membershipJson = {
  id: 'membership-1',
  role: 'recruiter',
  applications_seen_before: '2026-10-01T09:00:00+00:00',
};

/** A database holding Acme with these memberships of the caller (none or one). */
const acmeWith = (memberships: object[]) =>
  recordingDb((sql) =>
    /^SELECT .* FROM "public"\."companies"/s.test(sql)
      ? [{ ...companyRow, memberships: JSON.stringify(memberships) }]
      : [],
  );

const queries = (statements: string[]) =>
  statements.filter((sql) => !sql.startsWith('SELECT set_config'));

describe('CompaniesRepository.findMembership', () => {
  it('finds the company and the membership in one query', async () => {
    const db = acmeWith([membershipJson]);
    const companies = new CompaniesRepository(db.prisma, config);

    await expect(companies.findMembership('user-1', 'acme')).resolves.toEqual({
      id: 'membership-1',
      userId: 'user-1',
      role: 'recruiter',
      applicationsSeenBefore: new Date('2026-10-01T09:00:00Z'),
      company: {
        id: 'company-1',
        name: 'Acme',
        slug: 'acme',
        logoUrl: null,
        logoSource: null,
        brandColor: null,
      },
    });

    expect(queries(db.statements)).toHaveLength(1);
  });

  it("reads only the caller's membership of that company", async () => {
    const db = acmeWith([membershipJson]);

    await new CompaniesRepository(db.prisma, config).findMembership(
      'user-1',
      'acme',
    );

    const [sql] = queries(db.statements);
    expect(sql).toMatch(/"memberships"\."user_id" = \$\d/);
    expect(sql).toMatch(/"memberships"\."company_id" = "companies"\."id"/);
    expect(sql).toMatch(/"companies"\."slug" = \$\d/);
  });

  it('answers null for a user who is not a member', async () => {
    const companies = new CompaniesRepository(acmeWith([]).prisma, config);

    await expect(
      companies.findMembership('user-2', 'acme'),
    ).resolves.toBeNull();
  });

  it('answers null for a company that does not exist', async () => {
    const companies = new CompaniesRepository(recordingDb().prisma, config);

    await expect(
      companies.findMembership('user-1', 'nobody'),
    ).resolves.toBeNull();
  });
});

describe('CompaniesRepository.countUpTo', () => {
  it('reads the ids of all Companies, no more of them than asked for', async () => {
    const db = recordingDb(() => [{ id: 'company-1' }, { id: 'company-2' }]);

    await expect(new CompaniesRepository(db.prisma, config).countUpTo(20)).resolves.toBe(2);

    expect(db.statements).toHaveLength(1);
    expect(db.statements[0]).toMatch(/ LIMIT 20$/);
    expect(db.statements[0]).not.toContain(' WHERE ');
    expect(db.columnsRead('companies')).toEqual(['id']);
  });
});

describe('CompaniesRepository.createWithOwner', () => {
  const input = { name: 'Acme', slug: 'acme', ownerId: 'user-1' };
  /** A database that answers each statement, where the User owns a Company or not. */
  const databaseOf = (memberships: Record<string, unknown>[]) =>
    recordingDb((sql) => {
      if (sql.includes('FROM "public"."users"')) return [{ id: 'user-1' }];
      if (sql.startsWith('INSERT INTO "public"."companies"')) return [companyRow];
      if (sql.startsWith('INSERT INTO "public"."memberships"')) return [membershipRow];
      if (sql.includes('FROM "public"."memberships"')) return memberships;
      return [];
    });
  const membershipRow = {
    id: 'membership-1',
    user_id: 'user-1',
    company_id: 'company-1',
    role: 'owner',
    created_at: '2026-01-01 00:00:00+00',
    applications_seen_before: '2026-01-01 00:00:00+00',
  };
  const tableOf = (sql: string) =>
    /^(BEGIN|COMMIT|ROLLBACK|SELECT|INSERT)(?:.*?(?:FROM|INTO) "public"\."(\w+)")?/s
      .exec(sql)
      ?.slice(1)
      .filter(Boolean)
      .join(' ');

  it('locks the User, then looks for a Company of theirs, then inserts, in one transaction', async () => {
    const db = databaseOf([]);

    await expect(new CompaniesRepository(db.prisma, config).createWithOwner(input)).resolves.toMatchObject({ slug: 'acme' });

    expect(db.statements.map(tableOf)).toEqual([
      'BEGIN',
      'SELECT users',
      'SELECT memberships',
      'INSERT companies',
      'INSERT memberships',
      'COMMIT',
    ]);
    const [, lock, owned] = db.statements;
    // FOR UPDATE would also block the foreign-key check of every row that names this User.
    expect(lock).toMatch(/ FOR NO KEY UPDATE\b/);
    expect(db.filterOf(lock!)).toMatch(/^"id" = 'user-1'/);
    expect(db.filterOf(owned!)).toMatch(/^\(?"user_id" = 'user-1' AND "role" = 'owner'\)?/);
  });

  it('inserts nothing for a User who owns a Company', async () => {
    const db = databaseOf([membershipRow]);

    await expect(new CompaniesRepository(db.prisma, config).createWithOwner(input)).resolves.toBeNull();

    expect(db.statements.filter((sql) => sql.startsWith('INSERT'))).toEqual([]);
  });
});
