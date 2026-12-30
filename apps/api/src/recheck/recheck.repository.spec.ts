import { describe, expect, it } from 'vitest';
import { recordingDb } from '../testing/recording-db.js';
import { RecheckRepository } from './recheck.repository.js';

// The service spec uses a fake that keeps this rule, so only the real query can show that it is asked for.
describe('RecheckRepository.saveResult', () => {
  const ids = {
    companyId: 'c1111111-1111-4111-8111-111111111111',
    jobId: 'b1111111-1111-4111-8111-111111111111',
    applicationId: 'a1111111-1111-4111-8111-111111111111',
  };
  const result = { ...ids, version: 2, results: { r1: { matched: true, terms: ['go'] } }, missedMustHave: false };

  it('only inserts for an Application without a result', async () => {
    const db = recordingDb((sql) => (sql.startsWith('INSERT') ? [{}] : []));

    await new RecheckRepository(db.prisma).saveResult(result);

    expect(db.statements).toHaveLength(1);
  });

  it('replaces a result unless it is of a newer Requirements version', async () => {
    const db = recordingDb();

    await new RecheckRepository(db.prisma).saveResult(result);

    expect(db.statements).toHaveLength(2);
    const [insert, update] = db.statements;
    expect(insert).toMatch(
      /^INSERT INTO "public"\."application_requirement_results" .* ON CONFLICT \("application_id"\) DO NOTHING$/,
    );
    expect(update).toMatch(/^UPDATE "public"\."application_requirement_results" SET /);
    expect(db.filterOf(update!)).toBe(
      `(("company_id" = '${ids.companyId}' AND "job_id" = '${ids.jobId}' AND "application_id" = '${ids.applicationId}')` +
        ` AND "version" <= 2)`,
    );
  });
});
