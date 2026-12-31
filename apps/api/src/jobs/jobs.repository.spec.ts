import { describe, expect, it } from 'vitest';
import { recordingDb } from '../testing/recording-db.js';
import { JobsRepository } from './jobs.repository.js';

const COMPANY = 'c1111111-1111-4111-8111-111111111111';
const JOB = 'b1111111-1111-4111-8111-111111111111';
const OTHER_JOB = 'b2222222-2222-4222-8222-222222222222';

describe('JobsRepository.findJobIdsHolding', () => {
  it('asks for all Jobs in one statement, which counts per Job', async () => {
    const db = recordingDb((sql) => (sql.includes('GROUP BY') ? [{ job_id: JOB, held: 100 }] : []));

    await expect(new JobsRepository(db.prisma).findJobIdsHolding(COMPANY, [JOB, OTHER_JOB], 100)).resolves.toEqual(new Set([JOB]));

    expect(db.statements).toHaveLength(1);
    expect(db.filterOf(db.statements[0]!)).toBe(
      `("company_id" = '${COMPANY}' AND "job_id" IN ('${JOB}', '${OTHER_JOB}')) GROUP BY "job_id" HAVING COUNT(*) >= 100`,
    );
  });

  it('asks nothing without a Job', async () => {
    const db = recordingDb();

    await expect(new JobsRepository(db.prisma).findJobIdsHolding(COMPANY, [], 100)).resolves.toEqual(new Set());

    expect(db.statements).toEqual([]);
  });
});

// The service spec uses a fake that keeps this rule, so only the real statements can show that it is asked for.
describe('JobsRepository.createRequirementVersion', () => {
  const input = { companyId: COMPANY, jobId: JOB, version: 3, requirements: [] };
  const row = { id: 'd1111111-1111-4111-8111-111111111111', company_id: COMPANY, job_id: JOB, version: 3, requirements: '[]', created_at: '2026-01-01 00:00:00+00' };

  it("deletes the vectors of the Job's older versions last, in the same transaction", async () => {
    const db = recordingDb((sql) => (sql.startsWith('INSERT') ? [row] : []));

    await new JobsRepository(db.prisma).createRequirementVersion(input);

    expect(db.statements).toEqual([
      'BEGIN',
      expect.stringMatching(/^INSERT INTO "public"\."job_requirement_versions" /),
      expect.stringMatching(/^DELETE FROM "public"\."requirement_embeddings" /),
      'COMMIT',
    ]);
    expect(db.filterOf(db.statements[2]!)).toBe(
      `(("company_id" = '${COMPANY}' AND "job_id" = '${JOB}') AND "version" < 3)`,
    );
  });

  it('deletes nothing when another save took the number first', async () => {
    const db = recordingDb((sql) => {
      if (sql.startsWith('INSERT')) throw Object.assign(new Error('refused'), { code: '23505' });
      return [];
    });

    await expect(new JobsRepository(db.prisma).createRequirementVersion(input)).rejects.toMatchObject({ sqlState: '23505' });

    expect(db.statements.filter((sql) => sql.startsWith('DELETE'))).toEqual([]);
    expect(db.statements.at(-1)).toBe('ROLLBACK');
  });
});
