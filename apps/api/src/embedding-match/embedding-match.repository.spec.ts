import { describe, expect, it } from 'vitest';
import type { Embedder } from '../embedding/embedder.js';
import { recordingDb } from '../testing/recording-db.js';
import type { MatchScoreInput } from './embedding-match.js';
import { EmbeddingMatchRepository } from './embedding-match.repository.js';
import { EmbeddingMatchService } from './embedding-match.service.js';

const COMPANY = 'c1111111-1111-4111-8111-111111111111';
const JOB = 'b1111111-1111-4111-8111-111111111111';
const APPLICATION = 'a1111111-1111-4111-8111-111111111111';

// The service specs use a fake that keeps this rule, so only the real query can show that it is asked for.
describe('EmbeddingMatchRepository.failPendingScore', () => {
  it('is one UPDATE that only takes the row of this Application while it is pending', async () => {
    const db = recordingDb();

    await new EmbeddingMatchRepository(db.prisma).failPendingScore(COMPANY, JOB, APPLICATION);

    expect(db.statements).toHaveLength(1);
    const { sql, values } = db.sent.find((statement) => statement.sql === db.statements[0])!;
    expect(sql).toMatch(/^UPDATE "public"\."application_match_scores" SET /);
    const filter = sql.slice(sql.indexOf(' WHERE '));
    const filteredBy = Object.fromEntries(
      [...filter.matchAll(/"(\w+)" = \$(\d+)/g)].map((match) => [match[1], values[Number(match[2]) - 1]]),
    );
    expect(filteredBy).toEqual({
      company_id: COMPANY,
      job_id: JOB,
      application_id: APPLICATION,
      status: 'pending',
    });
    expect(db.valuesSet('application_match_scores', 'status')).toEqual(['not_scored']);
    expect(db.valuesSet('application_match_scores', 'reason')).toEqual(['embedder_failed']);
  });
});

describe('EmbeddingMatchRepository.saveScore', () => {
  const ids = { companyId: COMPANY, jobId: JOB, applicationId: APPLICATION, requirementsVersion: 2 };
  const scored: MatchScoreInput = { ...ids, status: 'scored', model: 'm', scores: { r1: 0.5 }, overall: 0.5, chunkerVersion: 3 };
  const OWN_ROW_OF_NO_NEWER_VERSION =
    `("company_id" = '${COMPANY}' AND "job_id" = '${JOB}' AND "application_id" = '${APPLICATION}')` +
    ` AND "requirements_version" <= 2`;

  /** Saves over a row that is already there, and returns the WHERE of the one UPDATE that follows. */
  async function updateFilterOf(input: MatchScoreInput): Promise<string> {
    const db = recordingDb();
    await new EmbeddingMatchRepository(db.prisma).saveScore(input);
    expect(db.statements).toHaveLength(2);
    expect(db.statements[0]).toMatch(/^INSERT INTO "public"\."application_match_scores" .* ON CONFLICT \("application_id"\) DO NOTHING$/);
    expect(db.statements[1]).toMatch(/^UPDATE "public"\."application_match_scores" SET /);
    return db.filterOf(db.statements[1]!);
  }

  it('only inserts for an Application without a row', async () => {
    const db = recordingDb((sql) => (sql.startsWith('INSERT') ? [{}] : []));

    await new EmbeddingMatchRepository(db.prisma).saveScore(scored);

    expect(db.statements).toHaveLength(1);
  });

  it('writes the chunker version with a score, and empties it on a row that is no longer scored', async () => {
    const versionSetBy = async (input: MatchScoreInput) => {
      const db = recordingDb();
      await new EmbeddingMatchRepository(db.prisma).saveScore(input);
      return db.valuesSet('application_match_scores', 'chunker_version');
    };

    expect(await versionSetBy(scored)).toEqual([3]);
    expect(await versionSetBy({ ...ids, status: 'not_scored', reason: 'cv_unreadable', model: null })).toEqual([null]);
  });

  it('replaces the row unless it is of a newer Requirements version', async () => {
    expect(await updateFilterOf(scored)).toBe(`(${OWN_ROW_OF_NO_NEWER_VERSION})`);
    for (const reason of ['cv_unreadable', 'model_changed'] as const) {
      expect(await updateFilterOf({ ...ids, status: 'not_scored', reason, model: null })).toBe(`(${OWN_ROW_OF_NO_NEWER_VERSION})`);
    }
  });

  it('does not replace a score of the same version by a failure of the embedder', async () => {
    expect(await updateFilterOf({ ...ids, status: 'not_scored', reason: 'embedder_failed', model: null })).toBe(
      `(${OWN_ROW_OF_NO_NEWER_VERSION} AND ("status" != 'scored' OR "requirements_version" < 2))`,
    );
  });
});

describe('EmbeddingMatchRepository.deleteOutdatedRequirementVectors', () => {
  /** Runs it for version 2 while `current` is the Job's highest one. Returns the statements. */
  async function whenCurrentIs(current: number) {
    const db = recordingDb((sql) => (sql.startsWith('SELECT') && !sql.includes('set_config') ? [{ version: current }] : []));
    await new EmbeddingMatchRepository(db.prisma).deleteOutdatedRequirementVectors(COMPANY, JOB, 2);
    return db;
  }

  it('deletes nothing while the version is the current one', async () => {
    const { statements } = await whenCurrentIs(2);

    expect(statements).toEqual([expect.stringMatching(/^SELECT .* FROM "public"\."job_requirement_versions" /)]);
  });

  it('deletes the vectors of every version before the current one', async () => {
    const db = await whenCurrentIs(4);

    expect(db.statements).toHaveLength(2);
    expect(db.statements[1]).toMatch(/^DELETE FROM "public"\."requirement_embeddings" /);
    expect(db.filterOf(db.statements[1]!)).toBe(`(("company_id" = '${COMPANY}' AND "job_id" = '${JOB}') AND "version" < 4)`);
  });
});

// Reads nothing either: the run and the CV text are given, as a Re-check does.
describe('one scoring', () => {
  it('writes the score and nothing of the CV', async () => {
    const db = recordingDb((sql) => (sql.startsWith('INSERT') ? [{}] : []));
    const vector = { model: 'm', dimensions: 1, vector: [1] };
    const embedder: Embedder = {
      pausedUntil: null,
      embed: async (texts) => ({ model: 'm', dimensions: 1, vectors: texts.map(() => [1]) }),
    };

    const { outcome } = await new EmbeddingMatchService(new EmbeddingMatchRepository(db.prisma), embedder).score(
      { companyId: COMPANY, jobId: JOB, applicationId: APPLICATION },
      {
        run: {
          requirements: { version: 1, requirements: [{ id: 'r1', text: 'Go', tier: 'must_have', keywords: [] }] },
          requirementVectors: [{ requirementId: 'r1', ...vector }],
        },
        cv: { status: 'readable', text: 'Ten years of Go' },
      },
    );

    expect(outcome).toBe('scored');
    expect(db.statements).toEqual([expect.stringMatching(/^INSERT INTO "public"\."application_match_scores" /)]);
  });
});
