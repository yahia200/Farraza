import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { recordingDb } from '../testing/recording-db.js';
import type { NewApplication } from './application.js';
import { ApplicationsRepository } from './applications.repository.js';

// There is no database in unit specs (see vitest.config.ts), so this does not run SQL. The first
// spec records what the repository asks the ORM for and pins the one filter the closed-job rule
// rests on: the service specs use a fake repository that is told which jobs are open, so only this
// proves the real query itself asks for `status: 'open'`.

type Where = Record<string, unknown> | ((...args: never[]) => unknown);

/** An ORM table that records every `where` and answers `first()` with a fixed row. */
function recordingTable(row: unknown) {
  const wheres: Where[] = [];
  const table = {
    wheres,
    where: (condition: Where) => {
      wheres.push(condition);
      return table;
    },
    include: () => table,
    orderBy: () => table,
    first: async () => row,
  };
  return table;
}

describe('ApplicationsRepository.findOpenJob', () => {
  it('asks the database for an open job only, in the company named by the slug', async () => {
    const company = recordingTable({ id: 'company-1', slug: 'acme' });
    const job = recordingTable(null); // what the database answers for a closed or draft job
    const prisma = { db: { orm: { public: { Company: company, Job: job } } } };
    const config = { getOrThrow: () => 'https://logos.example.com' } as unknown as ConfigService;
    const repository = new ApplicationsRepository(prisma as unknown as PrismaService, config);

    await expect(repository.findOpenJob('acme', 'backend')).resolves.toBeNull();

    expect(company.wheres).toEqual([{ slug: 'acme' }]);
    expect(job.wheres).toEqual([{ companyId: 'company-1', slug: 'backend', status: 'open' }]);
  });
});

describe('ApplicationsRepository.submit', () => {
  const ID = 'a1111111-1111-4111-8111-111111111111';
  const SUBMITTED_AT = '2026-03-10 09:00:00+00';

  /** A row holding every column a statement reads back: enough for the inserts to succeed. */
  function rowFor(sql: string) {
    const columns = [...sql.matchAll(/"\w+"\."(\w+)"/g)].map((match) => match[1]!);
    if (columns.length === 0) return [];
    const known: Record<string, string> = { id: ID, submitted_at: SUBMITTED_AT };
    return [Object.fromEntries(columns.map((column) => [column, known[column] ?? null]))];
  }

  /** Submits one Application and returns what was sent to the database. */
  async function submit(change: Partial<NewApplication>) {
    const db = recordingDb(rowFor);
    const config = { getOrThrow: () => 'https://logos.example.com' } as unknown as ConfigService;
    await new ApplicationsRepository(db.prisma, config).submit({
      companyId: ID,
      jobId: ID,
      formVersionId: ID,
      stageId: ID,
      status: 'active',
      screeningRejected: false,
      candidate: { email: 'ada@example.com', name: 'Ada', phone: '+201000000000' },
      answers: {},
      flags: [],
      files: [],
      cvText: null,
      requirementResult: null,
      matchScore: null,
      refreshLastApplicationAt: false,
      source: null,
      events: [{ type: 'applied', fromStageId: null, toStageId: ID, data: { source: null } }],
      ...change,
    });
    return db;
  }

  it('writes the matched counts in the same insert as the keyword result', async () => {
    const db = await submit({
      requirementResult: {
        version: 3,
        results: {},
        missedMustHave: true,
        mustHavesMatched: 2,
        niceToHavesMatched: 5,
      },
    });

    const inserts = db.sent.filter(({ sql }) => sql.includes('"application_requirement_results"'));
    expect(inserts).toHaveLength(1);
    const { sql, values } = inserts[0]!;
    const [, columns, parameters] = /^INSERT INTO \S+ \(([^)]*)\) VALUES \(([^)]*)\)/.exec(sql)!;
    const names = columns!.split(', ').map((column) => column.replaceAll('"', ''));
    const written = parameters!.split(', ').map((p) => (p.startsWith('$') ? values[parseInt(p.slice(1), 10) - 1] : p));
    expect(Object.fromEntries(names.map((name, i) => [name, written[i]]))).toMatchObject({
      version: 3,
      missed_must_have: true,
      must_haves_matched: 2,
      nice_to_haves_matched: 5,
    });
  });

  // The insert of the Application holds FOR KEY SHARE on the Job row. A SELECT ... FOR UPDATE after
  // it would deadlock two applicants of one job; a plain UPDATE of these columns does not.
  it("moves the job's last application date with one conditional UPDATE that locks nothing first", async () => {
    const db = await submit({ refreshLastApplicationAt: true });

    const onJobs = db.sent.filter(({ sql }) => sql.includes('"public"."jobs"'));
    expect(onJobs).toHaveLength(1);
    const { sql, values } = onJobs[0]!;
    expect(sql).toMatch(/^UPDATE "public"\."jobs" SET "last_application_at"/);
    expect(sql).toContain(
      '("jobs"."last_application_at" IS NULL OR "jobs"."last_application_at" < $5)',
    );
    // $5: 12 hours before the Application was submitted.
    expect(new Date(values[4] as string).toISOString()).toBe('2026-03-09T21:00:00.000Z');
    expect(db.statements.join('\n')).not.toContain('FOR UPDATE');
  });
});

describe('ApplicationsRepository.countApplicationsUpTo', () => {
  it('reads the ids of the Applications of any status, and no more than it was asked for', async () => {
    const db = recordingDb(() => [{ id: 'one' }, { id: 'two' }]);
    const config = { getOrThrow: () => 'https://logos.example.com' } as unknown as ConfigService;
    const repository = new ApplicationsRepository(db.prisma, config);
    const [company, job] = ['c1111111-1111-4111-8111-111111111111', 'b1111111-1111-4111-8111-111111111111'];

    await expect(repository.countApplicationsUpTo(company, job, 100)).resolves.toBe(2);

    expect(db.statements).toHaveLength(1);
    expect(db.columnsRead('applications')).toEqual(['id']);
    expect(db.filterOf(db.statements[0]!)).toBe(`("company_id" = '${company}' AND "job_id" = '${job}') LIMIT 100`);
  });
});
