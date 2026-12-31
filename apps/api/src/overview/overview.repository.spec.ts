import { describe, expect, it } from 'vitest';
import { recordingDb } from '../testing/recording-db.js';
import { OverviewRepository } from './overview.repository.js';

const newApplications = {
  companyId: 'company-1',
  membershipId: 'membership-1',
  submittedAfter: new Date('2026-01-01T00:00:00Z'),
  includeAutoRejected: true,
  openJobIds: ['job-1'],
};

const waitingForRating = {
  companyId: 'company-1',
  userId: 'user-1',
  interviewStageIds: ['stage-1'],
  excludedIds: [],
};

// The row as Postgres sends it: column names, with each included relation as a JSON array.
const listedRow = {
  id: 'application-1',
  submitted_at: '2026-01-02 03:04:05+00',
  status: 'active',
  flags: [],
  candidate: [{ name: 'Ada' }],
  job: [{ title: 'Backend', slug: 'backend' }],
};
const listed = {
  id: 'application-1',
  submittedAt: new Date('2026-01-02T03:04:05Z'),
  candidate: { name: 'Ada' },
  job: { title: 'Backend', slug: 'backend' },
};
const answer = (sql: string) =>
  sql.includes('FROM "public"."applications"') ? [listedRow] : [];

describe('OverviewRepository lists', () => {
  it('lists New applications reading only the candidate name and the Job title and slug', async () => {
    const db = recordingDb();

    await expect(
      new OverviewRepository(db.prisma).findNewApplications(
        newApplications,
        10,
      ),
    ).resolves.toEqual([]);

    expect(db.columnsRead('candidates')).toEqual(['name']);
    expect(db.columnsRead('jobs')).toEqual(['slug', 'title']);
  });

  it('reads the open Jobs as ids only', async () => {
    const db = recordingDb();

    await expect(
      new OverviewRepository(db.prisma).findOpenJobIds('company-1'),
    ).resolves.toEqual([]);

    expect(db.columnsRead('jobs')).toEqual(['id']);
  });

  it('looks up which Jobs are full in one statement, and none without a Job', async () => {
    const db = recordingDb();
    const repository = new OverviewRepository(db.prisma);

    await repository.findJobIdsHolding('company-1', [], 100);
    expect(db.statements).toEqual([]);

    await repository.findJobIdsHolding('company-1', ['job-1', 'job-2'], 100);
    expect(db.statements).toHaveLength(1);
    expect(db.filterOf(db.statements[0]!)).toBe(
      `("company_id" = 'company-1' AND "job_id" IN ('job-1', 'job-2')) GROUP BY "job_id" HAVING COUNT(*) >= 100`,
    );
  });

  it('looks up the interview Stages among the given Jobs, without reading the Jobs', async () => {
    const db = recordingDb((sql) =>
      sql.includes('FROM "public"."stages"') ? [{ id: 'stage-1' }] : [],
    );

    await expect(
      new OverviewRepository(db.prisma).findInterviewStageIds('company-1', [
        'job-1',
      ]),
    ).resolves.toEqual(['stage-1']);

    expect(db.statements).toHaveLength(1);
    expect(db.statementsReading('jobs')).toBe(0);
    expect(db.columnsRead('stages')).toEqual(['id']);
  });

  it('reads no Stage with no open Job', async () => {
    const db = recordingDb();

    await expect(
      new OverviewRepository(db.prisma).findInterviewStageIds('company-1', []),
    ).resolves.toEqual([]);

    expect(db.statements).toEqual([]);
  });

  it('reads only the Job title of the row a page sorted by Job starts after', async () => {
    const db = recordingDb();

    await expect(
      new OverviewRepository(db.prisma).findNewApplications(
        newApplications,
        10,
        'application-1',
        'job_asc',
      ),
    ).resolves.toEqual([]);

    expect(db.columnsRead('jobs')).toEqual(['title']);
  });

  it('lists Waiting for your rating reading only the candidate name and the Job title and slug', async () => {
    const db = recordingDb();

    await expect(
      new OverviewRepository(db.prisma).findWaitingForRating(
        waitingForRating,
        5,
      ),
    ).resolves.toEqual([]);

    expect(db.columnsRead('candidates')).toEqual(['name']);
    expect(db.columnsRead('jobs')).toEqual(['slug', 'title']);
  });

  it('counts New applications by reading ids under a LIMIT, not with count(*)', async () => {
    const statements: { sql: string }[] = [];
    const db = recordingDb((sql) => {
      statements.push({ sql });
      return sql.includes('FROM "public"."applications"')
        ? [{ id: 'application-1' }, { id: 'application-2' }]
        : [];
    });

    await expect(
      new OverviewRepository(db.prisma).countNewApplicationsUpTo(
        newApplications,
        100,
      ),
    ).resolves.toBe(2);

    expect(db.columnsRead('applications')).toEqual(['id']);
    const count = statements.find(({ sql }) =>
      sql.includes('FROM "public"."applications"'),
    );
    // Newest first: a Member has usually seen the older ones, which would be walked past first.
    expect(count?.sql).toContain(
      'ORDER BY "applications"."submitted_at" DESC, "applications"."id" DESC LIMIT 100',
    );
  });

  it('returns each New application with its candidate and Job', async () => {
    const db = recordingDb(answer);

    await expect(
      new OverviewRepository(db.prisma).findNewApplications(
        { ...newApplications, includeAutoRejected: false },
        1,
      ),
    ).resolves.toEqual([
      { ...listed, status: 'active', flags: [], events: [] },
    ]);
  });

  it('returns each application Waiting for your rating, with others excluded', async () => {
    const db = recordingDb(answer);

    await expect(
      new OverviewRepository(db.prisma).findWaitingForRating(
        { ...waitingForRating, excludedIds: ['application-2'] },
        1,
      ),
    ).resolves.toEqual([listed]);
    expect(db.columnsRead('candidates')).toEqual(['name']);
  });

  describe('the rows after one already listed', () => {
    const listAfter = async (rowExists: boolean, sort?: 'job_asc') => {
      const db = recordingDb((sql) => (rowExists ? answer(sql) : []));
      const rows = await new OverviewRepository(db.prisma).findNewApplications(
        newApplications,
        1,
        'application-1',
        sort,
      );
      const list = db.sent.find(({ sql }) => sql.includes('"flags"'));
      return { db, rows, list };
    };
    const plainBound = /"applications"\."submitted_at" < \$(\d+)/;

    it('start from its submitted_at, given as a plain bound beside the exact EXISTS', async () => {
      const { db, rows, list } = await listAfter(true);

      expect(rows).toHaveLength(1);
      expect(db.statements).toHaveLength(2);
      // 1 ms later than the row: a `Date` has no microseconds, so its own time could cut off
      // someone submitted within the same millisecond.
      const parameter = Number(plainBound.exec(list!.sql)?.[1]);
      expect(new Date(list!.values[parameter - 1] as string)).toEqual(
        new Date('2026-01-02T03:04:05.001Z'),
      );
      expect(list!.sql).toMatch(/EXISTS \(SELECT .*"last_shown"/);
    });

    it('are not read when the company has no such Application', async () => {
      const { db, rows } = await listAfter(false);

      expect(rows).toEqual([]);
      expect(db.statements).toHaveLength(1);
    });

    it('have no such bound sorted by Job, where an older row can come first', async () => {
      const { list } = await listAfter(true, 'job_asc');

      expect(list!.sql).not.toMatch(plainBound);
    });
  });

  it('moves the seen-before mark only forwards, checked by the UPDATE itself', async () => {
    const db = recordingDb();
    const seenBefore = new Date('2026-02-01T00:00:00Z');

    await new OverviewRepository(db.prisma).moveSeenBeforeForward(
      'company-1',
      'user-1',
      seenBefore,
    );

    expect(db.statements).toHaveLength(1);
    expect(db.valuesSet('memberships', 'applications_seen_before')).toEqual([
      seenBefore.toISOString(),
    ]);
    expect(db.statements[0]).toMatch(
      /WHERE .*"memberships"\."applications_seen_before" < \$\d+/,
    );
  });
});
