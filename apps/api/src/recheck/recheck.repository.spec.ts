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
  const result = {
    ...ids,
    version: 2,
    results: { r1: { matched: true, terms: ['go'] } },
    missedMustHave: false,
    mustHavesMatched: 1,
    niceToHavesMatched: 0,
  };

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
    // The counts go with the results they belong to, in both statements.
    const table = 'application_requirement_results';
    for (const column of ['results', 'must_haves_matched', 'nice_to_haves_matched']) {
      expect(insert).toContain(`"${column}"`);
    }
    expect(db.valuesSet(table, 'must_haves_matched')).toEqual([1]);
    expect(db.valuesSet(table, 'nice_to_haves_matched')).toEqual([0]);
    expect(db.valuesSet(table, 'results')).toHaveLength(1);
    expect(db.filterOf(update!)).toBe(
      `(("company_id" = '${ids.companyId}' AND "job_id" = '${ids.jobId}' AND "application_id" = '${ids.applicationId}')` +
        ` AND "version" <= 2)`,
    );
  });
});
