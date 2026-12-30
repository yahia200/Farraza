import { Injectable } from '@nestjs/common';
import type {
  Answers,
  FilePurpose,
  FormFields,
  RatingValues,
  Requirement,
  RequirementMatches,
  ScreeningFlag,
} from '@repo/shared';
import { bindText, bindUuid } from '../common/sql-params.js';
import type { StageKind } from '../jobs/job.js';
import { isForeignKeyViolation } from '../common/db-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ApplicationDetailRow,
  CardRow,
  CardRowWithAnswers,
  CvState,
  MatchScoreSummary,
  ApplicationFile,
  ApplicationStatus,
  DownloadableFile,
  NoteView,
  RequirementResultSummary,
  SavedRating,
} from './pipeline.js';
import { EVENT_FOR_STAGE, STATUS_FOR_STAGE } from './pipeline.js';

function toApplicationFile(row: {
  id: string;
  purpose: FilePurpose;
  fieldKey: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number | null;
}): ApplicationFile {
  return {
    id: row.id,
    purpose: row.purpose,
    fieldKey: row.fieldKey,
    originalName: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    durationSeconds: row.durationSeconds,
  };
}

/**
 * `criteria` is CHECKed to be an object and written only from the service's merge of a parsed
 * `saveRatingSchema` body (catalog keys to 1-5, never `null`), so the cast is as safe as the one for
 * `highlightedQuestionKeys`.
 */
function toRatingValues(row: { overall: number; criteria: unknown }): RatingValues {
  return { overall: row.overall, criteria: row.criteria as RatingValues['criteria'] };
}

function toCardRow(row: {
  id: string;
  stageId: string;
  status: ApplicationStatus;
  submittedAt: Date;
  email: string;
  phone: string;
  flags: unknown;
  candidate: { name: string };
}): CardRow {
  return {
    id: row.id,
    stageId: row.stageId,
    status: row.status,
    submittedAt: row.submittedAt,
    // The email and phone this application was sent with (the candidate row keeps the latest).
    candidate: { name: row.candidate.name, email: row.email, phone: row.phone },
    // CHECKed to be an array and written only by the submit from the evaluator's flag rules.
    flags: row.flags as ScreeningFlag[],
  };
}

@Injectable()
export class PipelineRepository {
  constructor(private readonly prisma: PrismaService) {}

  private get applications() {
    return this.prisma.db.orm.public.Application;
  }

  private get events() {
    return this.prisma.db.orm.public.ApplicationEvent;
  }

  private get notes() {
    return this.prisma.db.orm.public.Note;
  }

  private get ratings() {
    return this.prisma.db.orm.public.Rating;
  }

  private get requirementResults() {
    return this.prisma.db.orm.public.ApplicationRequirementResult;
  }

  private get matchScores() {
    return this.prisma.db.orm.public.ApplicationMatchScore;
  }

  private get requirementVersions() {
    return this.prisma.db.orm.public.JobRequirementVersion;
  }

  private get cvTexts() {
    return this.prisma.db.orm.public.CvText;
  }

  private get formVersions() {
    return this.prisma.db.orm.public.FormVersion;
  }

  /**
   * A job's cards, newest first. Only the card's own columns are read (`select`), never `answers`:
   * the board reads those through `findCardsWithAnswers`, and only when the Job has Highlighted
   * questions.
   */
  async findCards(companyId: string, jobId: string): Promise<CardRow[]> {
    const rows = await this.applications
      .select('id', 'stageId', 'status', 'submittedAt', 'email', 'phone', 'flags')
      .where({ companyId, jobId })
      .include('candidate')
      .orderBy((application) => application.submittedAt.desc())
      .all();

    return rows.map(toCardRow);
  }

  /**
   * A job's cards, newest first, with each Application's answers and the id of the form version
   * they answer. The versions themselves are not joined (`include('formVersion')` would repeat a
   * version's whole `fields` on every row); `findFormFields` reads each distinct one once.
   */
  async findCardsWithAnswers(companyId: string, jobId: string): Promise<CardRowWithAnswers[]> {
    const rows = await this.applications
      .select('id', 'stageId', 'status', 'submittedAt', 'email', 'phone', 'flags', 'formVersionId', 'answers')
      .where({ companyId, jobId })
      .include('candidate')
      .orderBy((application) => application.submittedAt.desc())
      .all();

    return rows.map((row) => ({
      ...toCardRow(row),
      formVersionId: row.formVersionId,
      answers: row.answers as Answers,
    }));
  }

  /**
   * The Average rating of each of these Applications of one company, by Application id, in one
   * grouped query (`GROUP BY application_id`). An Application with no Rating has no entry. `count`
   * is the number of Ratings (a Rating whose author left still counts, as in `summariseRatings`),
   * and `average` the plain mean of `overall`, never rounded.
   */
  async findRatingSummaries(
    companyId: string,
    applicationIds: readonly string[],
  ): Promise<Map<string, { count: number; average: number }>> {
    if (applicationIds.length === 0) return new Map();
    const rows = await this.ratings
      .where({ companyId })
      .where((rating) => rating.applicationId.in(applicationIds))
      .groupBy('applicationId')
      .aggregate((aggregate) => ({
        count: aggregate.count(),
        average: aggregate.avg('overall'),
      }));

    // `avg` is nullable in the types because an empty group has none, but a group exists only because it
    // has a row. Throw if that ever fails, rather than turn it into a 0 that reads as a real score.
    return new Map(
      rows.map((row) => {
        if (row.average === null) {
          throw new Error(`Rating group for application ${row.applicationId} has no average.`);
        }
        return [row.applicationId, { count: row.count, average: row.average }];
      }),
    );
  }

  /**
   * The stored Requirement result of every Application of this Job that has one, by Application id, in
   * one query by the company and the Job (the result row carries both). An Application with no row
   * (never checked, or a CV that was not `readable`) has no entry.
   */
  async findRequirementResults(companyId: string, jobId: string): Promise<Map<string, RequirementResultSummary>> {
    const rows = await this.requirementResults
      .select('applicationId', 'version', 'missedMustHave', 'results', 'mustHavesMatched', 'niceToHavesMatched')
      .where({ companyId, jobId })
      .all();
    return new Map(
      rows.map(({ applicationId, version, missedMustHave, results, mustHavesMatched, niceToHavesMatched }) => [
        applicationId,
        {
          version,
          missedMustHave,
          // A CHECKed object, written only by the submit and the Re-check from the matcher.
          results: results as RequirementMatches,
          // A CHECK allows only both null or neither.
          counts:
            mustHavesMatched === null || niceToHavesMatched === null
              ? null
              : { mustHavesMatched, niceToHavesMatched },
        },
      ]),
    );
  }

  /**
   * What became of the CV text of each of this Job's Applications with a CV, by Application id, in one
   * query. An Application without a CV has no entry. A CV with no `cv_texts` row (one from before CVs
   * were read) counts as `failed`: there is a CV, and no text from it. "Readable CV" means the same as
   * in `RecheckRepository.countNeeding`, so keep the two the same. Raw SQL for the same reason as
   * there: the contract has no relation from Application to File or CvText. The text itself is never
   * selected (ADR-0006).
   */
  async findCvStates(companyId: string, jobId: string): Promise<Map<string, CvState>> {
    const plan = this.prisma.db.raw.sql`
      SELECT a.id AS id, COALESCE(t.status, 'failed') AS cv_state
      FROM applications a
      JOIN files f ON f.application_id = a.id AND f.purpose = 'cv' AND f.status = 'uploaded'
      LEFT JOIN cv_texts t ON t.file_id = f.id
      WHERE a.company_id = ${bindUuid(companyId)}
        AND a.job_id = ${bindUuid(jobId)}
    `
      .returnsRow({ id: 'pg/uuid@1', cv_state: 'pg/text@1' })
      .build();
    const rows = await this.prisma.db.query(plan);
    // The enum's CHECK on `cv_texts.status` allows only these values.
    return new Map(rows.map((row) => [row.id, row.cv_state as CvState]));
  }

  /**
   * The embedding match of every Application of this Job that has a score row, by Application id, in
   * one query by the company and the Job (the row carries both). Only the version, status and overall
   * number are selected, never the per-Requirement `scores`. An Application with no row (never
   * scored, or no CV) has no entry.
   */
  async findMatchScores(companyId: string, jobId: string): Promise<Map<string, MatchScoreSummary>> {
    const rows = await this.matchScores
      .select('applicationId', 'requirementsVersion', 'status', 'score')
      .where({ companyId, jobId })
      .all();
    return new Map(
      rows.map((row) => [
        row.applicationId,
        { version: row.requirementsVersion, status: row.status, score: row.score },
      ]),
    );
  }

  /**
   * The `fields` of each of these form versions of this company's job, by version id. Unknown ids,
   * and ids of another job's or company's versions, are left out.
   */
  async findFormFields(
    companyId: string,
    jobId: string,
    versionIds: readonly string[],
  ): Promise<Map<string, FormFields>> {
    if (versionIds.length === 0) return new Map();
    const rows = await this.formVersions
      .select('id', 'fields')
      .where({ companyId, jobId })
      .where((version) => version.id.in(versionIds))
      .all();
    return new Map(rows.map((row) => [row.id, row.fields as FormFields]));
  }

  /**
   * Writes the membership's `application_views` row for the Application, false if there is nothing
   * to mark: no such Application under this company's Job, or the membership is gone. One
   * statement. Insert-or-ignore on UNIQUE (membership_id, application_id), so opening it again
   * changes nothing and the first `seen_at` stays. Raw SQL because the ORM has no insert from a
   * select and `db.sql` no `WITH`. The count is of the rows found, not inserted, so a repeat is
   * still true.
   */
  async markSeen(companyId: string, membershipId: string, jobSlug: string, applicationId: string): Promise<boolean> {
    const plan = this.prisma.db.raw.sql`
      WITH seen AS (
        SELECT a.company_id, a.id AS application_id
        FROM applications a
        JOIN jobs j ON j.id = a.job_id AND j.company_id = a.company_id
        WHERE a.id = ${bindUuid(applicationId)}
          AND a.company_id = ${bindUuid(companyId)}
          AND j.slug = ${bindText(jobSlug)}
      ), marked AS (
        INSERT INTO application_views (company_id, membership_id, application_id)
        SELECT company_id, ${bindUuid(membershipId)}, application_id FROM seen
        ON CONFLICT (membership_id, application_id) DO NOTHING
      )
      SELECT count(*)::int AS n FROM seen
    `
      .returnsRow({ n: 'pg/int4@1' })
      .build();
    try {
      const rows = await this.prisma.db.query(plan);
      return (rows[0]?.n ?? 0) > 0;
    } catch (error) {
      // The foreign key: the membership was removed since CompanyMemberGuard read it.
      if (isForeignKeyViolation(error)) return false;
      throw error;
    }
  }

  /** The application's current stage, or null if it isn't in this job. */
  async findStageOf(companyId: string, jobId: string, applicationId: string): Promise<string | null> {
    const row = await this.applications.where({ id: applicationId, companyId, jobId }).first();
    return row ? row.stageId : null;
  }

  async findDetail(
    companyId: string,
    jobId: string,
    applicationId: string,
  ): Promise<ApplicationDetailRow | null> {
    const row = await this.applications
      .where({ id: applicationId, companyId, jobId })
      .include('candidate', (candidate) => candidate.select('id', 'name'))
      .include('formVersion')
      .include('stage')
      .first();
    if (!row) return null;

    const [eventRows, noteRows, ratingRows, files, check, match] = await Promise.all([
      this.events
        .where({ applicationId })
        .orderBy((event) => event.createdAt.asc())
        .all(),
      this.notes
        .where({ applicationId })
        .include('author', (author) => author.select('name'))
        .orderBy((note) => note.createdAt.asc())
        .all(),
      // One query for every Member's Rating with the author's name (the `user` relation is null once the
      // user is gone: `user_id` is SET NULL). The Application above is already this company's and Job's.
      this.ratings
        .where({ companyId, applicationId })
        .include('user', (user) => user.select('name'))
        .orderBy((rating) => rating.createdAt.asc())
        .all(),
      this.findFiles(companyId, jobId, applicationId),
      this.requirementResults.where({ companyId, applicationId }).first(),
      // The scores, the chunk and Requirement vectors, and the CV text are never read here.
      this.matchScores
        .select('requirementsVersion', 'status', 'reason')
        .where({ companyId, jobId, applicationId })
        .first(),
    ]);
    const [cvState, requirements] = await Promise.all([
      this.findCvState(
        companyId,
        files.find((file) => file.purpose === 'cv'),
      ),
      check ? this.findRequirements(companyId, jobId, check.version) : [],
    ]);

    return {
      id: row.id,
      status: row.status,
      submittedAt: row.submittedAt,
      source: row.source,
      stage: { id: row.stage.id, name: row.stage.name, kind: row.stage.kind },
      candidate: {
        // A refined to-one include is typed nullable; `candidate_id` is a required foreign key.
        id: row.candidate!.id,
        name: row.candidate!.name,
        // The contact details this application was sent with.
        email: row.email,
        phone: row.phone,
      },
      fields: row.formVersion.fields as FormFields,
      cvMode: row.formVersion.cvMode,
      answers: row.answers as Answers,
      flags: row.flags as ScreeningFlag[],
      files,
      cvState,
      requirementCheck: check
        ? {
            version: check.version,
            missedMustHave: check.missedMustHave,
            // CHECKed objects/arrays, written only by the submit from the matcher and a parsed list.
            results: check.results as RequirementMatches,
            requirements,
          }
        : null,
      embeddingMatch: match
        ? {
            version: match.requirementsVersion,
            status: match.status,
            reason: match.reason,
          }
        : null,
      events: eventRows.map((event) => ({
        id: event.id,
        type: event.type,
        fromStageId: event.fromStageId,
        toStageId: event.toStageId,
        actorId: event.actorId,
        data: event.data,
        createdAt: event.createdAt,
      })),
      notes: noteRows.map((note) => ({
        id: note.id,
        body: note.body,
        authorId: note.authorId,
        authorName: note.author?.name ?? null,
        createdAt: note.createdAt,
      })),
      ratings: ratingRows.map((rating) => ({
        userId: rating.userId,
        userName: rating.user?.name ?? null,
        ...toRatingValues(rating),
        createdAt: rating.createdAt,
        updatedAt: rating.updatedAt,
      })),
    };
  }

  /**
   * What became of the Application's CV text: the status of the `cv_texts` row of its CV file, or
   * `none` when it has no CV file or that file has no row. Only `status` is selected: the text itself
   * is never read by a route (ADR-0006).
   */
  private async findCvState(companyId: string, cv: ApplicationFile | undefined): Promise<CvState> {
    if (!cv) return 'none';
    const text = await this.cvTexts.select('status').where({ companyId, fileId: cv.id }).first();
    return text?.status ?? 'none';
  }

  /**
   * The Requirements of each of these versions of the Job, by version, in one query; none for no
   * versions. A version whose row is gone has no entry.
   */
  async findRequirementsOfVersions(
    companyId: string,
    jobId: string,
    versions: readonly number[],
  ): Promise<Map<number, Requirement[]>> {
    if (versions.length === 0) return new Map();
    const rows = await this.requirementVersions
      .select('version', 'requirements')
      .where({ companyId, jobId })
      .where((row) => row.version.in(versions))
      .all();
    return new Map(rows.map((row) => [row.version, row.requirements as Requirement[]]));
  }

  /** The Requirements of this version of the Job, from its immutable row; `[]` if that row is gone. */
  private async findRequirements(companyId: string, jobId: string, version: number): Promise<Requirement[]> {
    const row = await this.requirementVersions
      .select('requirements')
      .where({ companyId, jobId, version })
      .first();
    return (row?.requirements ?? []) as Requirement[];
  }

  private get files() {
    return this.prisma.db.orm.public.File;
  }

  /** The files attached to an Application, oldest first. Pending files have no Application. */
  private async findFiles(
    companyId: string,
    jobId: string,
    applicationId: string,
  ): Promise<ApplicationFile[]> {
    const rows = await this.files
      .where({ companyId, jobId, applicationId, status: 'uploaded' })
      .orderBy((file) => file.createdAt.asc())
      .all();
    return rows.map(toApplicationFile);
  }

  /** One uploaded file of this Application, or null if it isn't that company's, job's and Application's. */
  async findFile(
    companyId: string,
    jobId: string,
    applicationId: string,
    fileId: string,
  ): Promise<DownloadableFile | null> {
    const row = await this.files
      .where({ id: fileId, companyId, jobId, applicationId, status: 'uploaded' })
      .first();
    return row ? { ...toApplicationFile(row), storageKey: row.storageKey } : null;
  }

  /** Returns null if the application is no longer in `from`. */
  async move(input: {
    companyId: string;
    applicationId: string;
    actorId: string;
    from: { id: string; name: string };
    to: { id: string; name: string; kind: StageKind };
  }): Promise<{ status: ApplicationStatus } | null> {
    const status = STATUS_FOR_STAGE[input.to.kind];

    return this.prisma.db.transaction(async (tx) => {
      const updated = await tx.orm.public.Application
        .where({ id: input.applicationId, stageId: input.from.id })
        // A moved Application is no longer where a reject Screening rule put it.
        .updateFirst({ stageId: input.to.id, status, screeningRejected: false });
      if (!updated) return null;

      await tx.orm.public.ApplicationEvent.create({
        companyId: input.companyId,
        applicationId: input.applicationId,
        type: EVENT_FOR_STAGE[input.to.kind],
        fromStageId: input.from.id,
        toStageId: input.to.id,
        actorId: input.actorId,
        data: { fromStageName: input.from.name, toStageName: input.to.name },
      });

      return { status };
    });
  }

  /**
   * Gives or replaces one Member's Rating and appends the `rated` event, in one transaction.
   * `resolve` gets the Member's current Rating as read inside the transaction (`null` on a first
   * rating) and returns the values to store, so the service owns the rules (carrying over dropped
   * Criteria) while the read and the write cannot be separated by another save. The event's `previous`
   * is that same read. This is last-write-wins by design (spec, "Confirmed details" 2): no condition
   * on `updated_at`, so two tabs of one Member saving at once can record a slightly wrong `previous`.
   */
  async saveRating(input: {
    companyId: string;
    applicationId: string;
    userId: string;
    stageName: string;
    resolve: (previous: RatingValues | null) => RatingValues;
  }): Promise<SavedRating> {
    return this.prisma.db.transaction(async (tx) => {
      // Scoped by company like every read here. The upsert below cannot be: its `conflictOn` names the
      // UNIQUE (application_id, user_id) key only, which is global (an Application id belongs to one
      // company, and the service has already checked that this one is the caller's).
      const existing = await tx.orm.public.Rating
        .where({ companyId: input.companyId, applicationId: input.applicationId, userId: input.userId })
        .first();
      const previous = existing ? toRatingValues(existing) : null;
      const current = input.resolve(previous);

      // `update` is non-empty, so the ORM also sets `updated_at` on the update branch
      // (`applyUpdateDefaults` in orm-client.mjs only runs when `update` has values).
      const saved = await tx.orm.public.Rating.upsert({
        create: {
          companyId: input.companyId,
          applicationId: input.applicationId,
          userId: input.userId,
          overall: current.overall,
          criteria: current.criteria,
        },
        update: { overall: current.overall, criteria: current.criteria },
        conflictOn: ['applicationId', 'userId'],
      });

      await tx.orm.public.ApplicationEvent.create({
        companyId: input.companyId,
        applicationId: input.applicationId,
        type: 'rated',
        actorId: input.userId,
        data: { previous, current, stage: input.stageName },
      });

      return { ...toRatingValues(saved), updatedAt: saved.updatedAt };
    });
  }

  async addNote(input: {
    companyId: string;
    applicationId: string;
    author: { id: string; name: string };
    body: string;
  }): Promise<NoteView> {
    return this.prisma.db.transaction(async (tx) => {
      const note = await tx.orm.public.Note.create({
        companyId: input.companyId,
        applicationId: input.applicationId,
        authorId: input.author.id,
        body: input.body,
      });

      await tx.orm.public.ApplicationEvent.create({
        companyId: input.companyId,
        applicationId: input.applicationId,
        type: 'note_added',
        actorId: input.author.id,
        data: { noteId: note.id },
      });

      return {
        id: note.id,
        body: note.body,
        authorId: input.author.id,
        authorName: input.author.name,
        createdAt: note.createdAt,
      };
    });
  }
}