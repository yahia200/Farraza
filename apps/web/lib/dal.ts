import 'server-only';
import { notFound, redirect } from 'next/navigation';
import type {
  ActivityEvent,
  ActivityNote,
  Answers,
  ApplicationStatus,
  CompanyCreation,
  CvMode,
  FilePurpose,
  FormFields,
  Highlight,
  HighlightKind,
  LogoSource,
  MatchedCounts,
  NotRankedReason,
  RatingSummary,
  RatingValues,
  RequirementTotals,
} from '@repo/shared';
import { type Requirement, type ScreeningFlag, type ScreeningRule } from '@repo/shared';
import { apiFetch, applicationPath, hasSessionCookie } from './api';

/**
 * Data Access Layer: the one place that resolves "who is signed in".
 * Pattern: node_modules/next/dist/docs/app/guides/authentication-with-cache-components.md (Step 1)
 */

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  /** Whether they opened the link emailed at sign-up (the dashboard reminds them until then). */
  emailVerified: boolean;
}



/**
 * The signed-in user, or a redirect to /sign-in.
 * `use cache: private` may read cookies and keeps the result in the browser
 * only. Callers must render inside a <Suspense> boundary.
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  'use cache: private';

  const user = await fetchCurrentUser();
  if (!user) {
    redirect('/sign-in');
  }
  return user;
}

/**
 * The signed-in user, or null for a signed-out visitor: for public pages that
 * only adapt to who is viewing (such as /verify-email). Same private cache and
 * <Suspense> rule as getCurrentUser().
 */
export async function getCurrentUserOrNull(): Promise<CurrentUser | null> {
  'use cache: private';

  return fetchCurrentUser();
}

/** For Route Handlers, which have no private cache: asks the API each time. Pages use the reads above. */
export async function isSignedIn(): Promise<boolean> {
  return (await fetchCurrentUser()) !== null;
}

async function fetchCurrentUser(): Promise<CurrentUser | null> {
  if (!(await hasSessionCookie())) {
    return null;
  }
  const response = await apiFetch('/api/users/me');
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not load the current user (HTTP ${response.status}).`);
  }

  const user = (await response.json()) as CurrentUser;
  // Expose only what the UI needs.
  return { id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified };
}

/** Mirrors CompanyWithRole in apps/api/src/companies/company.ts. */
export interface MyCompany {
  id: string;
  name: string;
  slug: string;
  /** The pasted link, or the address of the uploaded image. */
  logoUrl: string | null;
  logoSource: LogoSource | null;
  brandColor: string | null;
  role: 'owner' | 'admin' | 'recruiter' | 'interviewer';
}

/**
 * The companies the signed-in user belongs to. An empty list means they
 * haven't finished onboarding. Actions that change memberships or a company
 * (name, logo, color) must call revalidatePath() so this private cache, which
 * getCompany() reads too, doesn't serve a stale list.
 */
export async function getMyCompanies(): Promise<MyCompany[]> {
  'use cache: private';

  if (!(await hasSessionCookie())) {
    redirect('/sign-in');
  }
  const response = await apiFetch('/api/companies');
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    throw new Error(`Could not load your companies (HTTP ${response.status}).`);
  }

  const companies = (await response.json()) as MyCompany[];
  return companies.map(toMyCompany);
}

/**
 * Whether the signed-in user may create a company, why not, and whether they are on the waiting list. Only the two screens that create one
 * call it (onboarding and "Add company"), so no other page pays for it.
 */
export async function getCompanyCreation(): Promise<CompanyCreation> {
  'use cache: private';

  if (!(await hasSessionCookie())) {
    redirect('/sign-in');
  }
  const response = await apiFetch('/api/company-creation');
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    throw new Error(`Could not check if you may create a company (HTTP ${response.status}).`);
  }

  const { refusal, onWaitingList } = (await response.json()) as CompanyCreation;
  return { refusal, onWaitingList };
}

/**
 * One company the signed-in user belongs to, by slug, or the not-found page.
 * Picked from getMyCompanies(), which the dashboard layout reads too, so a page
 * load asks the API once. The list holds only your memberships, so this doubles
 * as the membership check for every /dashboard/[companySlug] page.
 */
export async function getCompany(slug: string): Promise<MyCompany> {
  const company = (await getMyCompanies()).find((mine) => mine.slug === slug);
  if (!company) {
    notFound();
  }
  return company;
}

/** Mirrors Member in apps/api/src/companies/company.ts (dates arrive as ISO strings). */
export interface CompanyMember {
  userId: string;
  name: string;
  email: string;
  role: MyCompany['role'];
  joinedAt: string;
}

/** The company's members. Any member may list them; the API checks membership. */
export async function getMembers(slug: string): Promise<CompanyMember[]> {
  'use cache: private';

  const response = await apiFetch(`/api/companies/${encodeURIComponent(slug)}/members`);
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Could not load the members (HTTP ${response.status}).`);
  }

  const members = (await response.json()) as CompanyMember[];
  return members.map(({ userId, name, email, role, joinedAt }) => ({ userId, name, email, role, joinedAt }));
}

export type JobStatus = 'draft' | 'open' | 'closed';

/** Mirrors Job in apps/api/src/jobs/job.ts (dates arrive as ISO strings). */
export interface CompanyJob {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  status: JobStatus;
  /** Whether it is open and takes no more Applications (the Application limit). It stays `open`. */
  full: boolean;
  openedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  /** Keys of the Job's Highlighted questions as last saved; may include keys the latest published form no longer has. */
  highlightedQuestionKeys: string[];
  /** Keys of the rating Criteria raters may score on this Job (catalog keys from `@repo/shared`, at most five). */
  ratingCriteria: string[];
  /** The Job's Screening rules as last saved (reject or flag, one question each); edited on the job's Settings tab. */
  screeningRules: ScreeningRule[];
  /** The Job's Requirements as last saved (keyword-match; edited on the Settings tab). */
  requirements: Requirement[];
  /** The Requirements' version number: 0 before any save, +1 per changed save. */
  requirementsVersion: number;
}

/** Mirrors Stage in apps/api/src/jobs/job.ts. */
export interface JobStage {
  id: string;
  name: string;
  position: number;
  kind: 'normal' | 'hired' | 'rejected';
}

const jobsPath = (companySlug: string, jobSlug?: string) =>
  `/api/companies/${encodeURIComponent(companySlug)}/jobs${jobSlug ? `/${encodeURIComponent(jobSlug)}` : ''}`;

/** A company's jobs, newest first (the API's order). */
export async function getJobs(companySlug: string): Promise<CompanyJob[]> {
  'use cache: private';

  const response = await apiFetch(jobsPath(companySlug));
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Could not load the jobs (HTTP ${response.status}).`);
  }
  return ((await response.json()) as CompanyJob[]).map(toCompanyJob);
}

/** What `getJob` returns: the job with its stages and where it stands against the limits (API `JobDetail`). */
export type LoadedJob = CompanyJob & { stages: JobStage[]; applicationCount: number; requirementsLocked: boolean };

/** One job with its pipeline stages, or the not-found page. */
export async function getJob(companySlug: string, jobSlug: string): Promise<LoadedJob> {
  'use cache: private';

  const response = await apiFetch(jobsPath(companySlug, jobSlug));
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Could not load the job (HTTP ${response.status}).`);
  }
  const job = (await response.json()) as LoadedJob;
  return {
    ...toCompanyJob(job),
    // API `JobDetail`: only the single-job payload carries these, so they are not on `CompanyJob`.
    applicationCount: job.applicationCount,
    requirementsLocked: job.requirementsLocked,
    stages: job.stages.map(({ id, name, position, kind }) => ({ id, name, position, kind })),
  };
}

/** Mirrors FormVersion in apps/api/src/forms/form.ts (dates arrive as ISO strings). */
export interface FormVersionView {
  version: number;
  fields: FormFields;
  cvMode: CvMode;
  publishedAt: string | null;
  updatedAt: string;
}

/** A job's application form: the version being edited and the one applicants see. */
export async function getJobForm(
  companySlug: string,
  jobSlug: string,
): Promise<{ draft: FormVersionView | null; published: FormVersionView | null }> {
  'use cache: private';

  const response = await apiFetch(`${jobsPath(companySlug, jobSlug)}/form`);
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Could not load the application form (HTTP ${response.status}).`);
  }
  const form = (await response.json()) as { draft: FormVersionView | null; published: FormVersionView | null };
  const pick = (v: FormVersionView | null) =>
    v && { version: v.version, fields: v.fields, cvMode: v.cvMode, publishedAt: v.publishedAt, updatedAt: v.updatedAt };
  return { draft: pick(form.draft), published: pick(form.published) };
}

function toCompanyJob({
  id,
  title,
  slug,
  description,
  status,
  full,
  openedAt,
  closedAt,
  createdAt,
  highlightedQuestionKeys,
  ratingCriteria,
  screeningRules,
  requirements,
  requirementsVersion,
}: CompanyJob): CompanyJob {
  return {
    id,
    title,
    slug,
    description,
    status,
    full,
    openedAt,
    closedAt,
    createdAt,
    highlightedQuestionKeys,
    ratingCriteria,
    screeningRules,
    requirements,
    requirementsVersion,
  };
}

/** Expose only what the UI needs. */
function toMyCompany({ id, name, slug, logoUrl, logoSource, brandColor, role }: MyCompany): MyCompany {
  return { id, name, slug, logoUrl, logoSource, brandColor, role };
}

// --- Applications (apps/api/src/pipeline) ------------------------------------

/**
 * A card's Average rating, mirroring CardRating in apps/api/src/pipeline/pipeline.ts: the plain mean
 * of the overall Ratings (not rounded; the UI shows one decimal) and how many Members gave one.
 * `{ average: null, count: 0 }` with none.
 */
export interface CardRating {
  average: number | null;
  count: number;
}

/** One application in a job's list, with the stage it's in. */
export interface ApplicationSummary {
  id: string;
  status: ApplicationStatus;
  submittedAt: string;
  candidate: { name: string; email: string; phone: string };
  stage: JobStage;
  /**
   * The answer to each of the Job's Highlighted questions, keyed by Question key: the raw
   * answer tagged by type (`formatHighlight` shows it, `highlightSortValue` sorts it), or null
   * for "—". Empty when the Job has none.
   */
  highlights: Record<string, Highlight | null>;
  rating: CardRating;
  /** The flag-outcome Screening rules that fired at submit, mirroring ApplicationCard.flags in apps/api/src/pipeline/pipeline.ts. `[]` for none. */
  flags: ScreeningFlag[];
  /** A must-have Requirement did not match the CV text, mirroring ApplicationCard.missedMustHave. False with no stored result (including an unreadable or failed CV). */
  missedMustHave: boolean;
  /** The texts of those must-haves, mirroring ApplicationCard.missedMustHaves. */
  missedMustHaves: string[];
  /** Where it stands among the Job's active Applications, mirroring ApplicationCard.matchRank. Null for "–": it can't be ranked. */
  matchRank: MatchRank | null;
  /** Why it can't be ranked, mirroring ApplicationCard.notRankedReason. Null with a rank. */
  notRankedReason: NotRankedReason | null;
}

/** Mirrors MatchRank in apps/api/src/pipeline/pipeline.ts: 1 for the best, with what it matched by keyword. */
export type MatchRank = { rank: number } & MatchedCounts;

/** Mirrors BoardMatchRank in apps/api/src/pipeline/pipeline.ts: the most an Application can match, and whether ranks are missing until a Re-check. */
export type BoardMatchRank = RequirementTotals & { needsRecheck: boolean };

/** Mirrors HighlightedQuestion in apps/api/src/pipeline/pipeline.ts: in form order, with the latest text. */
export interface HighlightedQuestion {
  key: string;
  label: string;
  /** What the Question's column holds, from its type in the latest published form: how it sorts. */
  kind: HighlightKind;
}

/** One card on the pipeline board: an application without its stage (the column is the stage). */
export type PipelineCard = Omit<ApplicationSummary, 'stage'>;

/** Mirrors BoardColumn in apps/api/src/pipeline/pipeline.ts: a stage and the applications in it. */
export interface PipelineColumn extends JobStage {
  applications: PipelineCard[];
}

/** A job's pipeline board: its columns, and the Highlighted questions each card answers. */
export interface PipelineBoardView {
  columns: PipelineColumn[];
  highlightedQuestions: HighlightedQuestion[];
  /** The picker's choices; null for those who can't manage Jobs, and with no published form. */
  highlightQuestionChoices: HighlightedQuestion[] | null;
  /** What the table says about its Match ranks; null when the Job has no current Requirements. */
  matchRank: BoardMatchRank | null;
}

/**
 * A job's pipeline board: its stages in order, each with its applications,
 * plus the Job's Highlighted questions. The table and the board views both
 * render from this one fetch (CandidatesViews flattens it for the table).
 */
export async function getPipelineBoard(companySlug: string, jobSlug: string): Promise<PipelineBoardView> {
  'use cache: private';

  const response = await apiFetch(`${jobsPath(companySlug, jobSlug)}/applications`);
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Could not load the applications (HTTP ${response.status}).`);
  }
  const board = (await response.json()) as PipelineBoardView;
  // Expose only what the UI needs.
  const columns = board.columns
    .map(({ id, name, position, kind, applications }) => ({
      id,
      name,
      position,
      kind,
      applications: applications.map(({ id: applicationId, status, submittedAt, candidate, highlights, rating, flags, missedMustHave, missedMustHaves, matchRank: cardRank, notRankedReason }) => ({
        id: applicationId,
        status,
        submittedAt,
        candidate: { name: candidate.name, email: candidate.email, phone: candidate.phone },
        highlights,
        rating: { average: rating.average, count: rating.count },
        flags,
        missedMustHave: missedMustHave === true,
        // The API of before this field sends none: the marker then has no tooltip.
        missedMustHaves: missedMustHaves ?? [],
        matchRank: cardRank && {
          rank: cardRank.rank,
          mustHavesMatched: cardRank.mustHavesMatched,
          niceToHavesMatched: cardRank.niceToHavesMatched,
        },
        // The API of before this field sends none: "–" then has no tooltip.
        notRankedReason: notRankedReason ?? null,
      })),
    }))
    .sort((a, b) => a.position - b.position);
  const toQuestion = ({ key, label, kind }: HighlightedQuestion) => ({ key, label, kind });
  const highlightedQuestions = board.highlightedQuestions.map(toQuestion);
  const highlightQuestionChoices = board.highlightQuestionChoices?.map(toQuestion) ?? null;
  const matchRank = board.matchRank && {
    mustHaves: board.matchRank.mustHaves,
    niceToHaves: board.matchRank.niceToHaves,
    needsRecheck: board.matchRank.needsRecheck,
  };
  return { columns, highlightedQuestions, highlightQuestionChoices, matchRank };
}

/**
 * One Member's Rating on an Application, as the detail returns it (RatingView in
 * apps/api/src/pipeline/pipeline.ts). `userId` is null when the author's user is gone
 * (`name` is then `FORMER_MEMBER_NAME`): that Rating is never the viewer's own. `criteria` holds the
 * scores as stored, so it can include Criteria the Job no longer uses.
 */
export interface RatingView extends RatingValues {
  userId: string | null;
  name: string;
  /** ISO timestamp. */
  updatedAt: string;
}

/** The questions whose reject rules fired, from an `auto_rejected` event (see `autoRejectedByOf`). */
export interface AutoRejectedBy {
  questionKeys: string[];
  questionLabels: string[];
}

/**
 * Reads an `auto_rejected` event's data in both shapes: `{ rules: [{ questionKey, questionLabel, ... }] }`
 * (Screening rules, docs/db-schema.md 4.3) and the older `{ fieldKey, fieldLabel }` from the field-level
 * reject setting. Anything unreadable gives empty lists, so the sheet never prints "undefined".
 */
export function autoRejectedByOf(data: unknown): AutoRejectedBy {
  const record = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  if (Array.isArray(record.rules)) {
    const rules = record.rules.filter(
      (rule): rule is { questionKey: string; questionLabel: string } =>
        typeof rule?.questionKey === 'string' && typeof rule?.questionLabel === 'string',
    );
    return { questionKeys: rules.map((r) => r.questionKey), questionLabels: rules.map((r) => r.questionLabel) };
  }
  return {
    questionKeys: typeof record.fieldKey === 'string' ? [record.fieldKey] : [],
    questionLabels: typeof record.fieldLabel === 'string' ? [record.fieldLabel] : [],
  };
}

/** Mirrors CvState in apps/api/src/pipeline/pipeline.ts. */
export type CvState = 'readable' | 'unreadable' | 'failed' | 'none';

/** Mirrors RequirementCheck in apps/api/src/pipeline/pipeline.ts. */
export interface RequirementCheckView {
  /** The Requirements version this Application was checked against. */
  version: number;
  missedMustHave: boolean;
  /** `matched: null` is "not checked": the Requirement has no keywords. */
  results: { id: string; text: string; tier: 'must_have' | 'nice_to_have'; matched: boolean | null; terms: string[] }[];
}

/** Mirrors ApplicationDetail in apps/api/src/pipeline/pipeline.ts (dates as ISO strings). */
export interface ApplicationDetailView {
  id: string;
  status: ApplicationStatus;
  submittedAt: string;
  source: string | null;
  stage: Pick<JobStage, 'id' | 'name' | 'kind'>;
  candidate: { name: string; email: string; phone: string };
  /** The form version the candidate answered (with knockout rules: members only). */
  fields: FormFields;
  /** That version's CV setting: whether the applicant was asked for a CV. */
  cvMode: CvMode;
  answers: Answers;
  /**
   * What the applicant sent: the CV and the answers to file questions, mirroring
   * ApplicationDetail.files. Metadata only: a download link lasts minutes, so it is minted per click
   * by the `getFileDownloadUrl` action and must never be created in a cached function.
   */
  files: ApplicationFileView[];
  /** Set when a reject Screening rule moved the application to Rejected: the questions of the rules that fired. */
  autoRejectedBy: AutoRejectedBy | null;
  /** The flag rules that fired at submit, with their reasons (members only), mirroring ApplicationDetail.flags. `[]` for none. */
  flags: ScreeningFlag[];
  /** What became of the CV's text, mirroring ApplicationDetail.cvState. The text itself never leaves the API. */
  cvState: CvState;
  /** The stored Requirement check, or null (never checked, or the CV was not `readable`), mirroring ApplicationDetail.requirementCheck. */
  requirementCheck: RequirementCheckView | null;
  /** The application's history and its notes, oldest first; `buildActivityTimeline` joins them. */
  events: ActivityEvent[];
  notes: ActivityNote[];
  /** Every Member's Rating, oldest first (the order they first rated). */
  ratings: RatingView[];
  /** The Average rating and the average per Criterion, over `ratings` (unrounded). */
  ratingSummary: RatingSummary;
  /** The signed-in User's id: which of `ratings` is their own. */
  viewerId: string;
  /** Their role in this company: whether they can move the candidate (`canMoveApplications`). */
  viewerRole: MyCompany['role'];
  /** The Job's Stages, in order. */
  stages: JobStage[];
  /** Keys of the Job's rating Criteria now; `ratings` can hold scores for Criteria it no longer uses. */
  ratingCriteria: string[];
  /** The Job's title, for the sheet over the overview. */
  jobTitle: string;
}

/** One application in full, or null if it isn't in this job (the sheet says so). */
export async function getApplication(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
): Promise<ApplicationDetailView | null> {
  'use cache: private';

  return readApplication(companySlug, jobSlug, applicationId);
}

/**
 * The same read without the cache, for the sheet over the overview: a save there revalidates nothing,
 * so a cached copy would leave the sheet one save behind
 * (`node_modules/next/dist/docs/app/api-reference/directives/use-cache-private.md`). Callers render
 * inside `<Suspense>`.
 */
export async function readApplication(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
): Promise<ApplicationDetailView | null> {
  const response = await apiFetch(applicationPath(companySlug, jobSlug, applicationId));
  if (response.status === 401) {
    redirect('/sign-in');
  }
  // 404: not in this job; 400: the id in the URL isn't a UUID (ParseUUIDPipe).
  if (response.status === 404 || response.status === 400) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not load the application (HTTP ${response.status}).`);
  }
  const detail = (await response.json()) as Omit<ApplicationDetailView, 'autoRejectedBy'>;
  const autoRejected = detail.events.find((event) => event.type === 'auto_rejected');
  return {
    id: detail.id,
    status: detail.status,
    submittedAt: detail.submittedAt,
    source: detail.source,
    stage: { id: detail.stage.id, name: detail.stage.name, kind: detail.stage.kind },
    candidate: { name: detail.candidate.name, email: detail.candidate.email, phone: detail.candidate.phone },
    fields: detail.fields,
    cvMode: detail.cvMode,
    answers: detail.answers,
    files: detail.files.map(({ id, purpose, fieldKey, originalName, mimeType, sizeBytes, durationSeconds }) => ({
      id,
      purpose,
      fieldKey,
      originalName,
      mimeType,
      sizeBytes,
      durationSeconds,
    })),
    autoRejectedBy: autoRejected ? autoRejectedByOf(autoRejected.data) : null,
    flags: detail.flags ?? [],
    cvState: detail.cvState ?? 'none',
    // Field by field like the rest; an unreadable or failed CV arrives as null, so no verdict can render.
    requirementCheck: detail.requirementCheck
      ? {
          version: detail.requirementCheck.version,
          missedMustHave: detail.requirementCheck.missedMustHave,
          results: detail.requirementCheck.results.map(({ id, text, tier, matched, terms }) => ({
            id,
            text,
            tier,
            matched,
            terms,
          })),
        }
      : null,
    events: detail.events.map(({ id, type, fromStageId, toStageId, actorId, data, createdAt }) => ({
      id,
      type,
      fromStageId,
      toStageId,
      actorId,
      data,
      createdAt,
    })),
    notes: detail.notes.map(({ id, body, authorId, authorName, createdAt }) => ({
      id,
      body,
      authorId,
      authorName,
      createdAt,
    })),
    ratings: detail.ratings.map(({ userId, name, overall, criteria, updatedAt }) => ({
      userId,
      name,
      overall,
      criteria,
      updatedAt,
    })),
    ratingSummary: {
      count: detail.ratingSummary.count,
      average: detail.ratingSummary.average,
      criteria: detail.ratingSummary.criteria,
    },
    viewerId: detail.viewerId,
    viewerRole: detail.viewerRole,
    stages: detail.stages.map(({ id, name, position, kind }) => ({ id, name, position, kind })),
    ratingCriteria: detail.ratingCriteria,
    jobTitle: detail.jobTitle,
  };
}

/** Mirrors ApplicationFile in apps/api/src/pipeline/pipeline.ts. No storage key, no link. */
export interface ApplicationFileView {
  id: string;
  /** `cv` for the CV slot, `answer` for the answer to the file question `fieldKey`. */
  purpose: FilePurpose;
  fieldKey: string | null;
  /** The applicant's own name for the file (untrusted text). */
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  /** What the browser declared for video and audio. */
  durationSeconds: number | null;
}

export interface OverviewApplication {
  id: string;
  submittedAt: string;
  candidate: { name: string };
  job: { title: string; slug: string };
}

/** What a Screening rule did to a New application, mirroring ApplicationMarker in apps/api/src/overview/overview.ts. */
export type ApplicationMarker = { type: 'flagged'; flags: ScreeningFlag[] } | { type: 'rejected'; reasons: string[] };

/** A row of New applications; an ordinary one has no marker. */
export interface NewApplication extends OverviewApplication {
  marker: ApplicationMarker | null;
}

/** A Job as the company overview lists it. */
export interface OverviewJob {
  title: string;
  slug: string;
}

export interface OverviewRecentJob extends OverviewJob {
  openedAt: string;
  lastApplicationAt: string | null;
}

/** Expose only what the UI needs. */
function toOverviewApplication({ id, submittedAt, candidate, job }: OverviewApplication): OverviewApplication {
  return { id, submittedAt, candidate: { name: candidate.name }, job: { title: job.title, slug: job.slug } };
}

function toOverviewJob({ title, slug }: OverviewJob): OverviewJob {
  return { title, slug };
}

function toNewApplication(row: NewApplication): NewApplication {
  return { ...toOverviewApplication(row), marker: row.marker };
}

/** Rows of New applications as the API sends them, with only what the UI needs. */
export function toNewApplications({ items }: { items: NewApplication[] }): NewApplication[] {
  return items.map(toNewApplication);
}

/** The two application lists of the overview, which the browser can read again on their own. */
export interface OverviewApplications {
  /**
   * The Member's Unseen Applications: the newest few, and how many there are. The API stops counting
   * at `NEW_APPLICATIONS_COUNT_LIMIT`; show the total with `formatNewApplicationsTotal`.
   */
  newApplications: { items: NewApplication[]; total: number };
  /** Interviewers only: the Applications this Member has yet to rate, oldest first. */
  waitingForRating?: { items: OverviewApplication[]; total: number };
}

/** Expose only what the UI needs. */
export function toOverviewApplications({
  newApplications,
  waitingForRating,
}: OverviewApplications): OverviewApplications {
  return {
    newApplications: { total: newApplications.total, items: toNewApplications(newApplications) },
    waitingForRating: waitingForRating && {
      total: waitingForRating.total,
      items: waitingForRating.items.map(toOverviewApplication),
    },
  };
}

/** What the API gives this Member on the company overview. */
export interface CompanyOverview {
  /** False for a company with no Job of any status. */
  hasJobs: boolean;
  /** Draft Jobs: the newest few, and how many there are. Only for those who manage Jobs. */
  unfinishedDrafts?: { items: OverviewJob[]; total: number };
  applications: OverviewApplications;
  /** Up to three open Jobs, the latest activity first. */
  recentJobs: OverviewRecentJob[];
  /** Open Jobs with no Application for 14 days; only for Members who manage Jobs. */
  quietJobs?: { items: OverviewJob[]; total: number };
}

/**
 * The company overview. Deliberately not `'use cache: private'` like the reads around it: the
 * browser may reuse a private-cache result for minutes, and the overview has to show what
 * colleagues did since (`node_modules/next/dist/docs/app/api-reference/functions/cacheLife.md`,
 * "Client cache behavior"). Callers render inside `<Suspense>`.
 */
export async function getOverview(companySlug: string): Promise<CompanyOverview> {
  const response = await apiFetch(`/api/companies/${encodeURIComponent(companySlug)}/overview`);
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok) {
    throw new Error(`Could not load the overview (HTTP ${response.status}).`);
  }
  const { hasJobs, newApplications, waitingForRating, recentJobs, quietJobs, unfinishedDrafts } =
    (await response.json()) as Omit<CompanyOverview, 'applications'> & OverviewApplications;
  // Expose only what the UI needs.
  return {
    hasJobs,
    unfinishedDrafts: unfinishedDrafts && {
      total: unfinishedDrafts.total,
      items: unfinishedDrafts.items.map(toOverviewJob),
    },
    applications: toOverviewApplications({ newApplications, waitingForRating }),
    recentJobs: recentJobs.map(({ title, slug, openedAt, lastApplicationAt }) => ({
      title,
      slug,
      openedAt,
      lastApplicationAt,
    })),
    quietJobs: quietJobs && {
      total: quietJobs.total,
      items: quietJobs.items.map(toOverviewJob),
    },
  };
}
