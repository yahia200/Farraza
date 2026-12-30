import { describe, expect, it } from 'vitest';
import type { StageKind } from '../jobs/job.js';
import { RecheckRepository } from '../recheck/recheck.repository.js';
import { recordingDb } from '../testing/recording-db.js';
import { PipelineRepository } from './pipeline.repository.js';

const AT = '2026-01-02 03:04:05+00';

// The rows as Postgres sends them: column names, with each included relation as a JSON array.
const applicationRow = {
  id: 'application-1',
  company_id: 'company-1',
  job_id: 'job-1',
  candidate_id: 'candidate-1',
  stage_id: 'stage-1',
  form_version_id: 'version-1',
  status: 'active',
  source: null,
  email: 'ada@example.com',
  phone: '+201000000000',
  answers: {},
  rejection_notified_at: null,
  flags: [],
  screening_rejected: false,
  submitted_at: AT,
  updated_at: AT,
  candidate: [{ id: 'candidate-1', name: 'Ada' }],
  formVersion: [{ fields: [], cv_mode: 'optional' }],
  stage: [{ id: 'stage-1', name: 'New', kind: 'applied' }],
};

// A note and a rating whose writer's account is gone.
const noteRow = {
  id: 'note-1',
  company_id: 'company-1',
  application_id: 'application-1',
  author_id: null,
  body: 'Call back',
  created_at: AT,
  updated_at: AT,
  author: [],
};
const ratingRow = {
  id: 'rating-1',
  company_id: 'company-1',
  application_id: 'application-1',
  user_id: null,
  overall: 4,
  criteria: {},
  created_at: AT,
  updated_at: AT,
  user: [],
};
const fileRow = {
  id: 'file-1',
  company_id: 'company-1',
  job_id: 'job-1',
  application_id: 'application-1',
  purpose: 'cv',
  field_key: null,
  status: 'uploaded',
  storage_key: 'companies/company-1/jobs/job-1/files/file-1',
  original_name: 'Ada CV.pdf',
  mime_type: 'application/pdf',
  size_bytes: 2048,
  duration_seconds: null,
  uploaded_at: AT,
  created_at: AT,
};

const eventRow = {
  id: 'event-1',
  company_id: 'company-1',
  application_id: 'application-1',
  type: 'stage_changed',
  from_stage_id: null,
  to_stage_id: null,
  actor_id: null,
  data: {},
  created_at: AT,
};

const answer = (sql: string) => {
  if (sql.includes('FROM "public"."applications"')) return [applicationRow];
  if (sql.includes('FROM "public"."notes"')) return [noteRow];
  if (sql.includes('FROM "public"."ratings"')) return [ratingRow];
  if (sql.includes('FROM "public"."files"')) return [fileRow];
  if (sql.includes('FROM "public"."cv_texts"')) return [{ status: 'readable' }];
  return [];
};

const findDetail = (db: ReturnType<typeof recordingDb>) =>
  new PipelineRepository(db.prisma).findDetail(
    'company-1',
    'job-1',
    'application-1',
  );

describe('PipelineRepository.findDetail', () => {
  it('reads only the name of a note author and of a rater', async () => {
    const db = recordingDb(answer);

    await findDetail(db);

    expect(db.columnsRead('users')).toEqual(['name']);
  });

  it('reads only the id and name of the candidate', async () => {
    const db = recordingDb(answer);

    await findDetail(db);

    expect(db.columnsRead('candidates')).toEqual(['id', 'name']);
  });

  it('gives a null name to a note and a rating whose writer is gone', async () => {
    const detail = await findDetail(recordingDb(answer));

    expect(detail?.candidate).toEqual({
      id: 'candidate-1',
      name: 'Ada',
      email: 'ada@example.com',
      phone: '+201000000000',
    });
    expect(detail?.notes.map((note) => note.authorName)).toEqual([null]);
    expect(detail?.ratings.map((rating) => rating.userName)).toEqual([null]);
  });

  it("reads the applicant's files once, for the list and for the CV's text", async () => {
    const db = recordingDb(answer);

    const detail = await findDetail(db);

    expect(detail?.files).toEqual([
      {
        id: 'file-1',
        purpose: 'cv',
        fieldKey: null,
        originalName: 'Ada CV.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        durationSeconds: null,
      },
    ]);
    expect(detail?.cvState).toBe('readable');
    expect(db.statementsReading('files')).toBe(1);
    // The tenant, Job and Application filters; a pending file never has an Application.
    const [sql] = db.statements.filter((statement) =>
      statement.includes('FROM "public"."files"'),
    );
    for (const column of ['company_id', 'job_id', 'application_id', 'status']) {
      expect(sql).toContain(`"files"."${column}" = $`);
    }
  });

  it('answers null for an application that is not in the job', async () => {
    await expect(findDetail(recordingDb())).resolves.toBeNull();
  });
});

describe('PipelineRepository.findDetail: the Requirements and the embedding match', () => {
  const requirement = (text: string) => [
    { id: 'requirement-1', text, tier: 'must_have', keywords: ['sql'] },
  ];
  const resultRow = {
    id: 'result-1',
    company_id: 'company-1',
    job_id: 'job-1',
    application_id: 'application-1',
    version: 1,
    results: {},
    missed_must_have: true,
    must_haves_matched: 0,
    nice_to_haves_matched: 0,
    checked_at: AT,
  };
  const scoreRow = {
    id: 'score-1',
    company_id: 'company-1',
    job_id: 'job-1',
    application_id: 'application-1',
    status: 'scored',
    reason: null,
    requirements_version: 2,
    model: 'model-1',
    scores: { 'requirement-1': 0.7 },
    score: 0.7,
    created_at: AT,
    updated_at: AT,
  };
  /** An Application checked against version 1 (unless `checked` is false) and scored against version 2. */
  const withRows = ({ checked }: { checked: boolean }) =>
    recordingDb((sql) => {
      if (sql.includes('FROM "public"."application_requirement_results"'))
        return checked ? [resultRow] : [];
      if (sql.includes('FROM "public"."application_match_scores"'))
        return [scoreRow];
      if (sql.includes('FROM "public"."job_requirement_versions"'))
        return [{ version: 1, requirements: requirement('SQL') }];
      return answer(sql);
    });

  it('reads those of the version the CV was checked against, in one query', async () => {
    const db = withRows({ checked: true });

    const detail = await findDetail(db);

    expect(detail?.requirementCheck?.requirements).toEqual(requirement('SQL'));
    expect(db.statementsReading('job_requirement_versions')).toBe(1);
    const [sql] = db.statements.filter((statement) => statement.includes('FROM "public"."job_requirement_versions"'));
    // 1 is the version it was checked against, 2 the one it was scored against.
    expect(db.filterOf(sql!)).toContain('"version" = 1');
  });

  it('does not read them for an Application that was scored but never checked', async () => {
    const db = withRows({ checked: false });

    const detail = await findDetail(db);

    expect(detail?.embeddingMatch?.version).toBe(2);
    expect(db.statementsReading('job_requirement_versions')).toBe(0);
  });

  it('reads only the version and the state of the embedding match, no score', async () => {
    const db = withRows({ checked: true });

    const detail = await findDetail(db);

    expect(detail?.embeddingMatch).toEqual({
      version: 2,
      status: 'scored',
      reason: null,
    });
    expect(db.columnsRead('application_match_scores')).toEqual([
      'reason',
      'requirements_version',
      'status',
    ]);
  });
});

// What the board reads for the Match rank. The service specs' fakes cannot show which columns are read
// or how the CV text is filtered.
describe('PipelineRepository: the board’s results, scores and CV state', () => {
  const read = async (
    method: 'findRequirementResults' | 'findMatchScores' | 'findCvStates',
    rows: Record<string, unknown>[] = [],
  ) => {
    const db = recordingDb(() => rows);
    const found = await new PipelineRepository(db.prisma)[method]('company-1', 'job-1');
    return { db, found };
  };

  it('reads each result with its matches, and empty counts as null, not 0', async () => {
    const results = { go: { matched: false, terms: [] } };
    const row = { application_id: 'a', version: 2, missed_must_have: true, results, must_haves_matched: 0, nice_to_haves_matched: 3 };
    const { db, found } = await read('findRequirementResults', [
      row,
      { ...row, application_id: 'b', must_haves_matched: null, nice_to_haves_matched: null },
    ]);

    expect(found).toEqual(
      new Map([
        ['a', { version: 2, missedMustHave: true, results, counts: { mustHavesMatched: 0, niceToHavesMatched: 3 } }],
        ['b', { version: 2, missedMustHave: true, results, counts: null }],
      ]),
    );
    expect(db.statements).toHaveLength(1);
  });

  it('reads the Requirements of several versions in one statement, and none for no versions', async () => {
    const db = recordingDb(() => [{ version: 1, requirements: [] }]);
    const repository = new PipelineRepository(db.prisma);

    await expect(repository.findRequirementsOfVersions('company-1', 'job-1', [])).resolves.toEqual(new Map());
    expect(db.statements).toEqual([]);

    await expect(repository.findRequirementsOfVersions('company-1', 'job-1', [1, 2])).resolves.toEqual(new Map([[1, []]]));
    expect(db.statements).toHaveLength(1);
    const { values } = db.sent.find(({ sql }) => sql === db.statements[0])!;
    expect(values).toEqual(expect.arrayContaining(['company-1', 'job-1', 1, 2]));
  });

  it('reads the version each score was made against, never the per-Requirement scores', async () => {
    const { db, found } = await read('findMatchScores', [
      { application_id: 'a', requirements_version: 2, status: 'scored', score: 0.5 },
    ]);

    expect(found).toEqual(new Map([['a', { version: 2, status: 'scored', score: 0.5 }]]));
    expect(db.statements).toHaveLength(1);
    expect(db.columnsRead('application_match_scores')).not.toContain('scores');
  });

  it('reads the state of each CV of the Job in one statement, never its text', async () => {
    const { db, found } = await read('findCvStates', [
      { id: 'a', cv_state: 'readable' },
      { id: 'b', cv_state: 'failed' },
    ]);

    expect(found).toEqual(new Map([['a', 'readable'], ['b', 'failed']]));
    expect(db.statements).toHaveLength(1);
    // A CV with no text row is still a CV, so it must not read as "no CV".
    expect(db.statements[0]?.trim()).toMatch(
      /^SELECT a\.id AS id, COALESCE\(t\.status, 'failed'\) AS cv_state\s+FROM applications a\s/,
    );
    const { values } = db.sent.find(({ sql }) => sql === db.statements[0])!;
    expect(values).toEqual(['company-1', 'job-1']);
  });

  // Otherwise the header could ask for a Re-check that finds nothing to do, or stay silent about one.
  it('means by "readable CV" what Re-check means by it', async () => {
    const cvJoins = (db: ReturnType<typeof recordingDb>) =>
      db.statements[0]!.split('\n').map((line) => line.trim()).filter((line) => /JOIN (files|cv_texts) /.test(line));
    const recheck = recordingDb();
    await new RecheckRepository(recheck.prisma).countNeeding('company-1', 'job-1', 1);
    const { db } = await read('findCvStates');

    const uploadedCv = "JOIN files f ON f.application_id = a.id AND f.purpose = 'cv' AND f.status = 'uploaded'";
    // The board reads the status that Re-check filters on, of the text of the same file.
    expect(cvJoins(db)).toEqual([uploadedCv, 'LEFT JOIN cv_texts t ON t.file_id = f.id']);
    expect(cvJoins(recheck)).toEqual([uploadedCv, "JOIN cv_texts t ON t.file_id = f.id AND t.status = 'readable'"]);
  });
});

describe('PipelineRepository.markSeen', () => {
  const markSeen = (db: ReturnType<typeof recordingDb>) =>
    new PipelineRepository(db.prisma).markSeen(
      'company-1',
      'membership-1',
      'engineer',
      'application-1',
    );

  it('checks and writes in one statement that keeps the first view, without reading the membership', async () => {
    const db = recordingDb(() => [{ n: 1 }]);

    await expect(markSeen(db)).resolves.toBe(true);

    expect(db.statements).toHaveLength(1);
    expect(db.statements[0]).toContain('INSERT INTO application_views');
    expect(db.statements[0]).toContain(
      'ON CONFLICT (membership_id, application_id) DO NOTHING',
    );
    expect(db.statements[0]).not.toContain('memberships');
  });

  it('answers false when there is no such Application under that Job', async () => {
    await expect(markSeen(recordingDb(() => [{ n: 0 }]))).resolves.toBe(false);
  });

  // What the database says when the membership was removed after the guard read it.
  it('answers false when the membership is gone', async () => {
    const db = recordingDb((sql) => {
      if (!sql.includes('INSERT INTO application_views')) return [];
      throw Object.assign(new Error('violates foreign key constraint'), {
        code: '23503',
        severity: 'ERROR',
      });
    });

    await expect(markSeen(db)).resolves.toBe(false);
  });
});

// `applications.screening_rejected` is stored, so a move that left it set would keep a moved
// Application listed as New; the service specs' fakes cannot show that.
describe('PipelineRepository.move', () => {
  it.each<StageKind>(['normal', 'hired', 'rejected'])(
    'takes the Application away from where a reject rule put it, moving to a %s Stage',
    async (kind) => {
      // `updateFirst` and `create` each need their row back.
      const db = recordingDb((sql) => {
        if (sql.startsWith('UPDATE')) return [applicationRow];
        if (sql.startsWith('INSERT')) return [eventRow];
        return [];
      });

      await new PipelineRepository(db.prisma).move({
        companyId: 'company-1',
        applicationId: 'application-1',
        actorId: 'user-1',
        from: { id: 'stage-rejected', name: 'Rejected' },
        to: { id: 'stage-2', name: 'Next', kind },
      });

      expect(db.valuesSet('applications', 'screening_rejected')).toEqual([
        false,
      ]);
    },
  );
});
