import type { NewApplicationsSort, ScreeningFlag } from '@repo/shared';

// The company overview (.scratch/dashboard-overview/spec.md, and .scratch/new-applications-feed/spec.md
// for reviewing the applications). One response holds every section a
// role gets; a section the role doesn't get, or that a later ticket adds, is its own key.

/** How many rows of Waiting for your rating the overview shows; the total is counted separately. */
export const WAITING_FOR_RATING_SHOWN = 5;

/** How many Jobs Recent jobs shows. */
export const RECENT_JOBS_SHOWN = 3;

/** How many rows of Quiet jobs the overview shows. */
export const QUIET_JOBS_SHOWN = 5;

/** An open Job is quiet after this many days with no Application (GLOSSARY.md, "Quiet job"). */
export const QUIET_AFTER_DAYS = 14;

/** How many rows of Unfinished drafts the overview shows; the total is counted separately. */
export const UNFINISHED_DRAFTS_SHOWN = 5;

/** Which Applications are Unseen for one Member of one company. */
export interface NewApplicationsQuery {
  companyId: string;
  membershipId: string;
  /** Only Applications submitted after this can be Unseen. */
  submittedAfter: Date;
  /** Whether Applications a Screening rule rejected are listed too, or only active ones. */
  includeAutoRejected: boolean;
  /** The company's open Jobs: only their Applications are listed. */
  openJobIds: string[];
}

/**
 * Which Applications wait for one Member's Rating: active, in one of `interviewStageIds`, not
 * rated by `userId` and not in `excludedIds`.
 */
export interface WaitingForRatingQuery {
  companyId: string;
  userId: string;
  /** The Stages of the company's open Jobs whose public label is `interview`; at least one. */
  interviewStageIds: string[];
  /** Applications the overview already shows elsewhere. */
  excludedIds: string[];
}

/** One row of an Application list on the overview. Nothing read from a CV and no score is here. */
export interface OverviewApplication {
  id: string;
  submittedAt: Date;
  candidate: { name: string };
  job: { title: string; slug: string };
}

/** What a Screening rule did to a New application, with its stored reasons for the tooltip. */
export type ApplicationMarker =
  | { type: 'flagged'; flags: ScreeningFlag[] }
  | { type: 'rejected'; reasons: string[] };

/** One row of New applications; an ordinary one has no marker. */
export interface NewApplicationRow extends OverviewApplication {
  marker: ApplicationMarker | null;
}

/** Which of a Member's New applications to read. */
export interface NextNewApplications {
  /** The last Application already listed, which need not be Unseen any more. */
  after?: string;
  limit: number;
  /** Newest first without it. */
  sort?: NewApplicationsSort;
}

/** New applications without their total. Fewer than were asked for means that nothing follows. */
export interface NewApplicationRows {
  items: NewApplicationRow[];
}

/** A New application as the repository reads it: what the service needs to choose the marker. */
export interface NewApplicationRecord extends OverviewApplication {
  /** `rejected` here always means rejected by a Screening rule and not moved since. */
  status: 'active' | 'rejected';
  /** The `auto_rejected` events of a rejected one; `[]` on an active one. */
  events: { type: string; data: unknown }[];
  /** The flag-outcome rules that fired at submit (`applications.flags`); `[]` for none. */
  flags: ScreeningFlag[];
}

/** One row of Unfinished drafts: a draft Job. */
export interface OverviewDraft {
  title: string;
  slug: string;
}

/** An open Job and when something last happened on it: the source of the Job sections. */
export interface OpenJobActivity {
  title: string;
  slug: string;
  /** When it was last opened: reopening moves it. */
  openedAt: Date;
  /** When an Application was last submitted to it, whatever became of it; up to 12 hours behind. */
  lastApplicationAt: Date | null;
}

/** An open Job as the repository reads it. The id is for filtering and is never in the response. */
export interface OpenJob extends OpenJobActivity {
  id: string;
}

/** The two Application lists: what `GET overview/applications` reads again on its own. */
export interface OverviewApplications {
  newApplications: {
    /** At most `NEW_APPLICATIONS_SHOWN` (`@repo/shared`), newest first. */
    items: NewApplicationRow[];
    /**
     * All of them, not only the ones in `items`, counted no further than
     * `NEW_APPLICATIONS_COUNT_LIMIT`: that value means more than 99.
     */
    total: number;
  };
  /** Interviewers only: the key is left out for every other role. */
  waitingForRating?: {
    /** At most `WAITING_FOR_RATING_SHOWN`, oldest submitted first. */
    items: OverviewApplication[];
    /** All of them, not only the ones in `items`, without those under New applications. */
    total: number;
  };
}

export interface Overview extends OverviewApplications {
  /** False for a company with no Job of any status: New applications is replaced then. */
  hasJobs: boolean;
  /** At most `RECENT_JOBS_SHOWN` open Jobs, the one with the latest activity first. */
  recentJobs: OpenJobActivity[];
  /** Only for Members who manage Jobs. */
  quietJobs?: {
    /** At most `QUIET_JOBS_SHOWN`, the longest quiet first. */
    items: Pick<OpenJobActivity, 'title' | 'slug'>[];
    /** All of them, not only the ones in `items`. */
    total: number;
  };
  /** Draft Jobs. Absent for a Member who doesn't manage Jobs. */
  unfinishedDrafts?: {
    /** At most `UNFINISHED_DRAFTS_SHOWN`, newest first. */
    items: OverviewDraft[];
    total: number;
  };
}
