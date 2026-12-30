import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import {
  FORMER_MEMBER_NAME,
  canManageJobs,
  checkRatingCriteria,
  highlightableQuestions,
  highlightKindOf,
  missedMustHaves,
  previewKindOf,
  summariseRatings,
  toHighlight,
  type Highlight,
  type LeafFormField,
  type RatingCriteriaScores,
} from '@repo/shared';
import { isUniqueViolation } from '../common/db-errors.js';
import type { CallerMembership, Membership } from '../companies/company.js';
import { currentRequirementsOf, type JobWithRequirements, type JobWithStages } from '../jobs/job.js';
import { JobsService } from '../jobs/jobs.service.js';
import type { User } from '../users/user.js';
import { ApplicationPolicy } from './application.policy.js';
import type { CreateNoteDto } from './dto/create-note.dto.js';
import type { MoveApplicationDto } from './dto/move-application.dto.js';
import type { SaveRatingDto } from './dto/save-rating.dto.js';
import { StorageService } from '../storage/storage.service.js';
import { DOWNLOAD_URL_TTL_SECONDS, viewUrlTtlSeconds } from '../storage/storage.js';
import { FormsRepository } from '../forms/forms.repository.js';
import { boardMatchRank, matchRanks } from './match-rank.js';
import type {
  ApplicationCard,
  ApplicationDetail,
  BoardColumn,
  BoardMatchRank,
  CardAddOns,
  CvState,
  EmbeddingMatchRow,
  EmbeddingMatchView,
  MatchState,
  RequirementCheck,
  RequirementCheckRow,
  RequirementResultSummary,
  FileLink,
  HighlightedQuestion,
  SavedRating,
} from './pipeline.js';
import { PipelineRepository } from './pipeline.repository.js';

/** A Move whose starting Stage is no longer true, whether the sender's screen or our own read is behind. */
function justMovedByAColleague(): ConflictException {
  return new ConflictException('Someone else just moved this candidate. Reload and try again.');
}

/**
 * The Criteria scores to store after a save: start from the Member's existing scores, drop each
 * Criterion the request sends as `null` (clear), set each number, and leave every other key alone.
 * That last part is how a score for a Criterion the Job no longer uses survives a re-rate (the
 * request can only address the Job's current Criteria). Nothing stored is ever `null`.
 */
function mergeCriteria(existing: Record<string, number>, requested: RatingCriteriaScores): Record<string, number> {
  const merged = { ...existing };
  for (const [key, score] of Object.entries(requested)) {
    if (score === null || score === undefined) delete merged[key];
    else merged[key] = score;
  }
  return merged;
}

/**
 * The Requirement check the sheet shows: each Requirement of the version the result was checked
 * against, with that version's text and tier. An `unreadable` or `failed` CV never gets a verdict (a
 * failed read must not look like a missing skill), whatever row might exist; a Requirement with keywords
 * but no stored verdict reads as not matched, and one without keywords as not checked.
 */
function requirementCheckOf(cvState: CvState, row: RequirementCheckRow | null): RequirementCheck | null {
  if (!row || cvState !== 'readable') return null;
  return {
    version: row.version,
    missedMustHave: row.missedMustHave,
    results: row.requirements.map((requirement) => {
      const match = row.results[requirement.id];
      return {
        id: requirement.id,
        text: requirement.text,
        tier: requirement.tier,
        // No keywords: "not checked" (null), whether or not a verdict was stored.
        matched: requirement.keywords.length === 0 ? null : (match?.matched ?? false),
        terms: match?.terms ?? [],
      };
    }),
  };
}

/** A Question of the published form as the list and its picker see it: in form order, latest text. */
function highlightedQuestionOf(question: LeafFormField): HighlightedQuestion {
  return { key: question.key, label: question.label, kind: highlightKindOf(question) };
}

/** A stored status as the web sees it: a `pending` row is "scoring". */
function matchStateOf(row: Pick<EmbeddingMatchRow, 'status' | 'reason'>): MatchState {
  if (row.status === 'pending') return { status: 'scoring' };
  if (row.status === 'scored') return { status: 'scored' };
  // CHECK `application_match_scores_reason_iff_not_scored`: a not-scored row always has a reason.
  if (row.reason === null) throw new Error('A not-scored match row has no reason.');
  return { status: 'not_scored', reason: row.reason };
}

function embeddingMatchOf(row: EmbeddingMatchRow | null): EmbeddingMatchView | null {
  return row && { version: row.version, state: matchStateOf(row) };
}

@Injectable()
export class PipelineService {
  constructor(
    private readonly pipeline: PipelineRepository,
    private readonly jobs: JobsService,
    private readonly authorization: AuthorizationService,
    private readonly storage: StorageService,
    private readonly forms: FormsRepository,
  ) {}

  /**
   * A job's stages, each with its cards, plus the Job's Highlighted questions and what its Match ranks
   * are out of (`matchRank`, null while the Job has no current Requirements). Any member may read
   * it, interviewers included (the membership guard and the job lookup are the access check). Those
   * who can manage Jobs also get the picker's choices; everyone else, and a Job with no published
   * form, gets `null`.
   */
  async board(membership: Membership, jobSlug: string) {
    const job = await this.jobs.getWithRequirements(membership, jobSlug);
    const canChoose = canManageJobs(membership.role);
    // The latest published form, never the draft. One read serves the choices and the chosen; it is
    // skipped when neither is wanted.
    const published =
      canChoose || job.highlightedQuestionKeys.length > 0 ? await this.forms.findLatestPublished(job.id) : null;
    const highlightable = published ? highlightableQuestions(published.fields) : [];
    // Stored keys the form no longer has are dropped here on every read, not at publish.
    const highlightedQuestions = highlightable
      .filter((question) => job.highlightedQuestionKeys.includes(question.key))
      .map(highlightedQuestionOf);
    const rows = await this.cardsOf(membership.company.id, job.id, highlightedQuestions);
    const { cards, matchRank } = await this.cardsAndMatchRank(membership.company.id, job, rows);

    const columns: BoardColumn[] = job.stages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      position: stage.position,
      kind: stage.kind,
      applications: cards.filter((card) => card.stageId === stage.id),
    }));

    return {
      job: { title: job.title, slug: job.slug, status: job.status },
      columns,
      matchRank,
      highlightedQuestions,
      highlightQuestionChoices: canChoose && published ? highlightable.map(highlightedQuestionOf) : null,
    };
  }

  /**
   * The job's cards, each with its answer to every Highlighted question, resolved against the
   * Question of the same key in the Application's own form version (so an older Application shows
   * the option labels its applicant saw). With no Highlighted question, answers are not read.
   */
  private async cardsOf(
    companyId: string,
    jobId: string,
    highlighted: HighlightedQuestion[],
  ): Promise<Omit<ApplicationCard, CardAddOns>[]> {
    if (highlighted.length === 0) {
      const rows = await this.pipeline.findCards(companyId, jobId);
      return rows.map((row) => ({ ...row, highlights: {} }));
    }

    const rows = await this.pipeline.findCardsWithAnswers(companyId, jobId);
    const versionIds = [...new Set(rows.map((row) => row.formVersionId))];
    const versions = await this.pipeline.findFormFields(companyId, jobId, versionIds);
    // Per version, its highlightable Questions by key: a key the version lacks, or has on a
    // Question that can't be highlighted there, reads as null.
    const questionsByVersion = new Map(
      [...versions].map(([id, fields]) => [
        id,
        new Map(highlightableQuestions(fields).map((question) => [question.key, question])),
      ]),
    );

    return rows.map(({ formVersionId, answers, ...row }) => {
      const questions = questionsByVersion.get(formVersionId);
      const highlights: Record<string, Highlight | null> = {};
      for (const { key } of highlighted) {
        const question = questions?.get(key);
        highlights[key] = question ? toHighlight(question, answers[key]) : null;
      }
      return { ...row, highlights };
    });
  }

  /**
   * Adds each card's Average rating, missed must-have marker and Match rank, and works out the
   * board's own `matchRank`. Four queries for the whole board, run together, never one per
   * card, and none at all when the Job has no Applications. The CV query is also skipped for a Job
   * without current Requirements, which has no ranks. The rating is a grouped query by the ids of the
   * cards just read (a Rating has no job id); a card whose Application has no Rating gets
   * `{ average: null, count: 0 }`. The marker is the stored result's missed must-have; a card with no
   * stored result is not marked. It names the must-haves by the version each CV was checked against, so
   * a marked result of older Requirements costs one more query, for all such versions together. The
   * scores only break ties in the rank.
   */
  private async cardsAndMatchRank(
    companyId: string,
    job: JobWithRequirements,
    cards: Omit<ApplicationCard, CardAddOns>[],
  ): Promise<{ cards: ApplicationCard[]; matchRank: BoardMatchRank | null }> {
    const current = currentRequirementsOf(job);
    if (cards.length === 0) return { cards: [], matchRank: boardMatchRank([], current) };

    const [summaries, results, matches, cvStates] = await Promise.all([
      this.pipeline.findRatingSummaries(
        companyId,
        cards.map((card) => card.id),
      ),
      this.pipeline.findRequirementResults(companyId, job.id),
      this.pipeline.findMatchScores(companyId, job.id),
      job.requirements.length > 0 ? this.pipeline.findCvStates(companyId, job.id) : new Map<string, CvState>(),
    ]);
    const rankRows = cards.map(({ id, status }) => ({
      id,
      status,
      cvState: cvStates.get(id) ?? 'none',
      result: results.get(id),
      match: matches.get(id),
    }));
    const ranks = matchRanks(rankRows, current);
    const marked = [...results.values()].filter((result) => result.missedMustHave);
    const olderVersions = new Set(marked.map(({ version }) => version).filter((version) => version !== current.version));
    const requirementsOf = await this.pipeline.findRequirementsOfVersions(companyId, job.id, [...olderVersions]);
    requirementsOf.set(current.version, current.requirements);
    const missedBy = (result: RequirementResultSummary | undefined): string[] =>
      result?.missedMustHave ? missedMustHaves(requirementsOf.get(result.version) ?? [], result.results) : [];
    return {
      cards: cards.map((card) => ({
        ...card,
        rating: summaries.get(card.id) ?? { average: null, count: 0 },
        missedMustHave: results.get(card.id)?.missedMustHave ?? false,
        missedMustHaves: missedBy(results.get(card.id)),
        ...(ranks.get(card.id) ?? { matchRank: null, notRankedReason: null }),
      })),
      matchRank: boardMatchRank(rankRows, current),
    };
  }

  async detail(membership: Membership, jobSlug: string, applicationId: string): Promise<ApplicationDetail> {
    const job = await this.jobs.get(membership, jobSlug);
    const detail = await this.pipeline.findDetail(membership.company.id, job.id, applicationId);
    if (!detail) throw new NotFoundException();
    const { ratings: ratingRows, requirementCheck: checkRow, embeddingMatch: matchRow, ...rest } = detail;
    const ratings = ratingRows.map((rating) => ({
      userId: rating.userId,
      name: rating.userName ?? FORMER_MEMBER_NAME,
      overall: rating.overall,
      criteria: rating.criteria,
      updatedAt: rating.updatedAt,
    }));
    return {
      ...rest,
      requirementCheck: requirementCheckOf(detail.cvState, checkRow),
      embeddingMatch: embeddingMatchOf(matchRow),
      ratings,
      ratingSummary: summariseRatings(ratings),
      viewerId: membership.userId,
      viewerRole: membership.role,
      jobTitle: job.title,
      stages: job.stages.map(({ id, name, position, kind }) => ({ id, name, position, kind })),
      ratingCriteria: job.ratingCriteria,
    };
  }

  /**
   * A short-lived link that downloads one file under the applicant's own file name. Opening a file
   * writes no history event. The link is minted per request and must never be cached.
   */
  async downloadLink(
    membership: Membership,
    jobSlug: string,
    applicationId: string,
    fileId: string,
  ): Promise<FileLink> {
    const job = await this.jobs.get(membership, jobSlug);
    const file = await this.pipeline.findFile(membership.company.id, job.id, applicationId, fileId);
    if (!file) throw new NotFoundException();

    const url = await this.storage.createDownloadUrl(file.storageKey, file.originalName);
    return { url, expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS };
  }

  /**
   * A short-lived link that shows one file in place (inline disposition, the stored content type
   * pinned; video and audio last longer, `viewUrlTtlSeconds`). Same access and isolation as
   * `downloadLink`, and likewise never cached. Only types the
   * candidate sheet renders get one (`previewKindOf`): an inline link for anything else could make
   * the bucket's origin render a hostile file as a page, so those answer 400 and the sheet offers
   * the download instead.
   */
  async viewLink(
    membership: Membership,
    jobSlug: string,
    applicationId: string,
    fileId: string,
  ): Promise<FileLink> {
    const job = await this.jobs.get(membership, jobSlug);
    const file = await this.pipeline.findFile(membership.company.id, job.id, applicationId, fileId);
    if (!file) throw new NotFoundException();
    if (!previewKindOf(file.mimeType)) {
      throw new BadRequestException('This file cannot be previewed. Download it instead.');
    }

    const url = await this.storage.createViewUrl(file.storageKey, file.originalName, file.mimeType);
    return { url, expiresInSeconds: viewUrlTtlSeconds(file.mimeType) };
  }

  /**
   * The Stage this Application is in now, from the Job's own stages. 404 if the Application isn't in
   * this company's Job (or, which cannot happen, sits in a Stage the Job doesn't have).
   */
  private async currentStageOf(membership: Membership, job: JobWithStages, applicationId: string) {
    const stageId = await this.pipeline.findStageOf(membership.company.id, job.id, applicationId);
    const stage = stageId ? job.stages.find((candidate) => candidate.id === stageId) : undefined;
    if (!stage) throw new NotFoundException();
    return stage;
  }

  /**
   * This Member has had the Application on screen, so it is no longer Unseen for them. No policy
   * call, like `detail`: whoever can open an Application may mark it, every role included.
   */
  async markSeen(membership: CallerMembership, jobSlug: string, applicationId: string): Promise<void> {
    const marked = await this.pipeline.markSeen(
      membership.company.id,
      membership.id,
      jobSlug,
      applicationId,
    );
    // No such Job or Application in this company's Job, or the membership was removed just now.
    if (!marked) throw new NotFoundException();
  }

  async move(
    user: User,
    membership: Membership,
    jobSlug: string,
    applicationId: string,
    dto: MoveApplicationDto,
  ) {
    await this.authorization.authorize(ApplicationPolicy, 'move', user, membership);

    const job = await this.jobs.get(membership, jobSlug);
    const to = job.stages.find((stage) => stage.id === dto.stageId);
    if (!to) throw new BadRequestException('That stage is not part of this job.');

    const from = await this.currentStageOf(membership, job, applicationId);
    if (from.id === to.id) throw new ConflictException('The candidate is already in that stage.');
    // The sender's screen is out of date: going ahead would undo a colleague's move.
    if (dto.fromStageId && dto.fromStageId !== from.id) throw justMovedByAColleague();

    const moved = await this.pipeline.move({
      companyId: membership.company.id,
      applicationId,
      actorId: user.id,
      from: { id: from.id, name: from.name },
      to: { id: to.id, name: to.name, kind: to.kind },
    });
    if (!moved) {
      throw justMovedByAColleague();
    }

    return { id: applicationId, stageId: to.id, status: moved.status };
  }

  async addNote(
    user: User,
    membership: Membership,
    jobSlug: string,
    applicationId: string,
    dto: CreateNoteDto,
  ) {
    await this.authorization.authorize(ApplicationPolicy, 'addNote', user, membership);

    const job = await this.jobs.get(membership, jobSlug);
    const stageId = await this.pipeline.findStageOf(membership.company.id, job.id, applicationId);
    if (!stageId) throw new NotFoundException();

    return this.pipeline.addNote({
      companyId: membership.company.id,
      applicationId,
      author: { id: user.id, name: user.name },
      body: dto.body,
    });
  }

  /**
   * Gives or replaces the caller's own Rating on an Application (any status) and records a `rated`
   * event. The user is the session's, never the body's.
   */
  async rate(
    user: User,
    membership: Membership,
    jobSlug: string,
    applicationId: string,
    dto: SaveRatingDto,
  ): Promise<SavedRating> {
    await this.authorization.authorize(ApplicationPolicy, 'rate', user, membership);

    const job = await this.jobs.get(membership, jobSlug);
    const stage = await this.currentStageOf(membership, job, applicationId);

    const requested = dto.criteria ?? {};
    const checked = checkRatingCriteria(requested, job.ratingCriteria);
    if (!checked.ok) {
      throw new BadRequestException({
        message: 'Some criteria are not used for this job.',
        // The shared check reports the Criterion key; the validation pipe's errors are paths into the
        // body, so prefix these to give one path shape per route (as saveHighlightedQuestions does).
        errors: checked.errors.map((error) => ({ ...error, path: `criteria.${error.path}` })),
      });
    }

    try {
      return await this.pipeline.saveRating({
        companyId: membership.company.id,
        applicationId,
        userId: user.id,
        stageName: stage.name,
        resolve: (previous) => ({
          overall: dto.overall,
          criteria: mergeCriteria(previous?.criteria ?? {}, requested),
        }),
      });
    } catch (error) {
      // The save is an upsert (`ON CONFLICT`), so the (application, user) key cannot clash with
      // itself; this guards any other unique constraint the table may gain, in the repo's usual way.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Your rating was just saved from somewhere else. Try again.');
      }
      throw error;
    }
  }
}