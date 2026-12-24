import { describe, expect, it } from 'vitest';
import type { StageKind } from '../jobs/job.js';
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

  it('answers null for an application that is not in the job', async () => {
    await expect(findDetail(recordingDb())).resolves.toBeNull();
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
