import type {
  Answers,
  CvMode,
  FilePurpose,
  FormFields,
  Highlight,
  HighlightKind,
  MatchedCounts,
  NotRankedReason,
  RatingSummary,
  RatingValues,
  Requirement,
  RequirementMatches,
  RequirementTier,
  RequirementTotals,
  ScreeningFlag,
} from '@repo/shared';
import type { NotScoredReason } from '../embedding-match/embedding-match.js';
import type { MemberRole } from '../companies/company.js';
import type { Stage, StageKind } from '../jobs/job.js';

export type ApplicationStatus = 'active' | 'rejected' | 'hired' | 'withdrawn';

/**
 * A card's Average rating: the same `count` and `average` as `summariseRatings` (the mean of the
 * `overall` scores, not rounded, `null` with no Ratings), without the per-Criterion part.
 */
export type CardRating = Pick<RatingSummary, 'count' | 'average'>;

export interface ApplicationCard {
  id: string;
  stageId: string;
  status: ApplicationStatus;
  submittedAt: Date;
  candidate: { name: string; email: string; phone: string };
  /**
   * The answer to each of the Job's Highlighted questions, keyed by Question key: the raw answer
   * tagged by type (`toHighlight`; a select as its labels from this Application's own form
   * version), or null when unanswered or when that version has no such Question. The web app
   * formats and sorts it. Empty when the Job has none.
   */
  highlights: Record<string, Highlight | null>;
  /** The Average rating and how many Members gave one; `{ average: null, count: 0 }` with none. */
  rating: CardRating;
  /** The flag-outcome Screening rules that fired at submit, as stored (`applications.flags`); `[]` for none. */
  flags: ScreeningFlag[];
  /**
   * A must-have Requirement did not match this Application's CV text, from its stored result
   * (`application_requirement_results.missed_must_have`). False with no stored result, which includes
   * every unreadable, failed or missing CV, and a miss of only nice-to-haves.
   */
  missedMustHave: boolean;
  /**
   * The texts of those must-haves, as in the Requirements version the CV was checked against, in that
   * version's order. `[]` when `missedMustHave` is false.
   */
  missedMustHaves: string[];
  /**
   * Where this Application stands among the Job's active ones (`matchRanks`), or null when it can't be
   * ranked. A guide for the reviewer: it never rejects, moves or flags anyone.
   */
  matchRank: MatchRank | null;
  /** Why `matchRank` is null; null with a rank, and when the Job has no current Requirements. */
  notRankedReason: NotRankedReason | null;
}

/**
 * Where an Application's embedding match stands: `scoring` (a pending row), `scored`, or `not_scored`
 * with why. A missing row is not a state: it reads as null where this type is used.
 */
export type MatchState =
  | { status: 'scoring' }
  | { status: 'scored' }
  | { status: 'not_scored'; reason: NotScoredReason };

/** An Application's Match rank, 1 for the best, with how many Requirements it matched by keyword. */
export type MatchRank = { rank: number } & MatchedCounts;

/** What the board says about its Match ranks as a whole. */
export type BoardMatchRank = RequirementTotals & {
  /** An active Application with a readable CV has no keyword result, or one of older Requirements. */
  needsRecheck: boolean;
};

/** An `application_requirement_results` row as the board reads it. */
export interface RequirementResultSummary {
  /** The `job_requirement_versions.version` it was checked against. */
  version: number;
  missedMustHave: boolean;
  /** Per Requirement id. Only names the missed must-haves: the matched terms never leave with a card. */
  results: RequirementMatches;
  /** Null: not filled in yet (a row from before the counts were stored), never 0. */
  counts: MatchedCounts | null;
}

/**
 * An `application_match_scores` row as the board reads it, without the per-Requirement scores. It only
 * breaks ties in the Match rank and never leaves the API.
 */
export interface MatchScoreSummary {
  /** The `job_requirement_versions.version` it was scored against. */
  version: number;
  status: 'pending' | 'scored' | 'not_scored';
  /** The overall number; null unless `scored` (a CHECK on the table). */
  score: number | null;
}

/** The part of a card the service adds from other reads: rating, marker and Match rank, or why there is none. */
export type CardAddOns = 'rating' | 'missedMustHave' | 'missedMustHaves' | 'matchRank' | 'notRankedReason';

/** A card as `PipelineRepository` reads it, before the service adds the Highlighted answers, the rating and the markers. */
export type CardRow = Omit<ApplicationCard, 'highlights' | CardAddOns>;

/** A card row plus what the service needs to resolve its Highlighted answers. Stays inside the API. */
export interface CardRowWithAnswers extends CardRow {
  /** The form version the applicant answered, whose Questions resolve the answers. */
  formVersionId: string;
  answers: Answers;
}

/** One of a Job's Highlighted questions, with its text from the latest published form. */
export interface HighlightedQuestion {
  key: string;
  label: string;
  /** What the column holds, from the Question's type in the latest published form. */
  kind: HighlightKind;
}

export interface BoardColumn {
  id: string;
  name: string;
  position: number;
  kind: StageKind;
  applications: ApplicationCard[];
}

export interface ApplicationEventView {
  id: string;
  type: string;
  fromStageId: string | null;
  toStageId: string | null;
  actorId: string | null;
  data: unknown;
  createdAt: Date;
}

export interface NoteView {
  id: string;
  body: string;
  authorId: string | null;
  authorName: string | null;
  createdAt: Date;
}

export interface ApplicationDetail {
  id: string;
  status: ApplicationStatus;
  submittedAt: Date;
  source: string | null;
  stage: { id: string; name: string; kind: StageKind };
  candidate: { id: string; name: string; email: string; phone: string };
  fields: FormFields;
  /** The CV setting of the form version the applicant saw, so the sheet knows whether a CV was asked for. */
  cvMode: CvMode;
  answers: Answers;
  /** What the applicant sent: the CV and the answers to file questions, oldest first. No storage keys. */
  files: ApplicationFile[];
  /** The flag-outcome Screening rules that fired at submit, with their reasons (members only); `[]` for none. */
  flags: ScreeningFlag[];
  events: ApplicationEventView[];
  notes: NoteView[];
  /** What became of the CV's text: only `readable` can have Requirement results. CV text is never returned. */
  cvState: CvState;
  /** The stored Requirement check, or null when there is none (never checked, or CV not `readable`). */
  requirementCheck: RequirementCheck | null;
  /**
   * The embedding match: its state and the version it was scored against, or null when the Application
   * has no score row. No score, vector, passage or CV text is ever in it. Nothing on screen shows it:
   * the end-to-end tests read it to know that scoring worked.
   */
  embeddingMatch: EmbeddingMatchView | null;
  /** Every Member's Rating of this Application, oldest first. */
  ratings: RatingView[];
  /** The count, the average and the per-Criterion averages of `ratings` (`summariseRatings`). */
  ratingSummary: RatingSummary;
  /** The User asking: which of `ratings` is their own, without a request for the current user. */
  viewerId: string;
  /** Their role, so the page knows whether to offer a Move without a request for the company. */
  viewerRole: MemberRole;
  /** For the sheet over the overview, which is not on the Job's own page. */
  jobTitle: string;
  /** The Job's Stages, in order: where the Application can be moved. */
  stages: Omit<Stage, 'publicLabel'>[];
  /** Keys of the Job's rating Criteria now, as last saved; `ratings` can hold scores for others. */
  ratingCriteria: string[];
}

/** `none`: no CV text row (no CV, or one never read). The others are `cv_texts.status`. */
export type CvState = 'readable' | 'unreadable' | 'failed' | 'none';

/** One Requirement with its verdict for this Application: text and tier come from the checked version. */
export interface RequirementResultView {
  id: string;
  text: string;
  tier: RequirementTier;
  /** `null`: "not checked", the Requirement has no keywords (neither a hit nor a miss). */
  matched: boolean | null;
  /** The listed keywords that matched, as the manager wrote them. */
  terms: string[];
}

export interface RequirementCheck {
  /** The `job_requirement_versions.version` this Application was checked against. */
  version: number;
  missedMustHave: boolean;
  /** One entry per Requirement of that version, in its order. */
  results: RequirementResultView[];
}

/** The stored check as `PipelineRepository` reads it: the raw result beside the version it names. */
export interface RequirementCheckRow {
  version: number;
  missedMustHave: boolean;
  results: RequirementMatches;
  /** The Requirements of `version` (looked up by Job and version); `[]` if the version row is gone. */
  requirements: Requirement[];
}

export interface EmbeddingMatchView {
  /** The `job_requirement_versions.version` the Application was scored against. */
  version: number;
  state: MatchState;
}

/** The Application's score row as the detail reads it: the version and the status, without its scores. */
export interface EmbeddingMatchRow {
  version: number;
  status: 'pending' | 'scored' | 'not_scored';
  reason: NotScoredReason | null;
}

/**
 * One Member's Rating as the detail shows it. `userId` and `name` describe the author: `userId` is null
 * and `name` is "Former member" when the author's user is gone (the Rating stays and still counts).
 * `criteria` is as stored, so it can hold scores for Criteria the Job no longer uses.
 */
export interface RatingView extends RatingValues {
  userId: string | null;
  name: string;
  updatedAt: Date;
}

/** A Rating as `PipelineRepository` reads it: the author's name is null when the author's user is gone. */
export interface RatingRow extends RatingValues {
  userId: string | null;
  userName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The detail as `PipelineRepository.findDetail` reads it, before the service resolves names and the summary. */
export type ApplicationDetailRow = Omit<
  ApplicationDetail,
  | 'ratings'
  | 'ratingSummary'
  | 'requirementCheck'
  | 'embeddingMatch'
  | 'viewerId'
  | 'viewerRole'
  | 'jobTitle'
  | 'stages'
  | 'ratingCriteria'
> & {
  ratings: RatingRow[];
  requirementCheck: RequirementCheckRow | null;
  embeddingMatch: EmbeddingMatchRow | null;
};

/** A Rating as the API answers after a save: the Member's own scores and when they were saved. */
export type SavedRating = RatingValues & { updatedAt: Date };

/** A file an applicant sent with an Application, as recruiters see it: no storage key. */
export interface ApplicationFile {
  id: string;
  /** `cv` for the built-in CV slot, `answer` for the answer to a file question. */
  purpose: FilePurpose;
  /** The file question's key for an `answer`; null for the CV. */
  fieldKey: string | null;
  /** The applicant's own name for the file (untrusted text). */
  originalName: string;
  /** The type of the file, as stored on its row. */
  mimeType: string;
  sizeBytes: number;
  /** What the browser declared for video and audio; null for other files. */
  durationSeconds: number | null;
}

/** An `ApplicationFile` plus where its bytes are. Stays inside the API: never sent to a client. */
export interface DownloadableFile extends ApplicationFile {
  storageKey: string;
}

/** A short-lived link to a file's bytes. */
export interface FileLink {
  url: string;
  expiresInSeconds: number;
}

export const STATUS_FOR_STAGE: Record<StageKind, ApplicationStatus> = {
  normal: 'active',
  hired: 'hired',
  rejected: 'rejected',
};

export const EVENT_FOR_STAGE: Record<StageKind, 'stage_changed' | 'hired' | 'rejected'> = {
  normal: 'stage_changed',
  hired: 'hired',
  rejected: 'rejected',
};