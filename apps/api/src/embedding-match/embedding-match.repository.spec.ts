import { describe, expect, it } from 'vitest';
import { recordingDb } from '../testing/recording-db.js';
import { EmbeddingMatchRepository } from './embedding-match.repository.js';

// The service specs use a fake that keeps this rule, so only the real query can show that it is asked for.
describe('EmbeddingMatchRepository.failPendingScore', () => {
  it('is one UPDATE that only takes the row of this Application while it is pending', async () => {
    const db = recordingDb();
    const company = 'c1111111-1111-4111-8111-111111111111';
    const job = 'b1111111-1111-4111-8111-111111111111';
    const application = 'a1111111-1111-4111-8111-111111111111';

    await new EmbeddingMatchRepository(db.prisma).failPendingScore(company, job, application);

    expect(db.statements).toHaveLength(1);
    const { sql, values } = db.sent.find((statement) => statement.sql === db.statements[0])!;
    expect(sql).toMatch(/^UPDATE "public"\."application_match_scores" SET /);
    const filter = sql.slice(sql.indexOf(' WHERE '));
    const filteredBy = Object.fromEntries(
      [...filter.matchAll(/"(\w+)" = \$(\d+)/g)].map((match) => [match[1], values[Number(match[2]) - 1]]),
    );
    expect(filteredBy).toEqual({
      company_id: company,
      job_id: job,
      application_id: application,
      status: 'pending',
    });
    expect(db.valuesSet('application_match_scores', 'status')).toEqual(['not_scored']);
    expect(db.valuesSet('application_match_scores', 'reason')).toEqual(['embedder_failed']);
  });
});
