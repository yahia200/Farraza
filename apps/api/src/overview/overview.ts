// The company overview (.scratch/dashboard-overview/spec.md). One response holds every section a
// role gets; a section the role doesn't get, or that a later ticket adds, is its own key.

/** How many rows of New applications the overview shows; the total is counted separately. */
export const NEW_APPLICATIONS_SHOWN = 5;

/** The signed-in Member as the overview needs them: whose views count, and from when. */
export interface OverviewViewer {
  membershipId: string;
  /** Every Application submitted before this counts as seen: the join date, until "mark all as seen" moves it. */
  applicationsSeenBefore: Date;
}

/** Which Applications are Unseen for one Member of one company. */
export interface NewApplicationsQuery {
  companyId: string;
  membershipId: string;
  /** Only Applications submitted after this can be Unseen. */
  submittedAfter: Date;
}

/** One row of an Application list on the overview. Nothing read from a CV and no score is here. */
export interface OverviewApplication {
  id: string;
  submittedAt: Date;
  candidate: { name: string };
  job: { title: string; slug: string };
}

/** How many rows of Unfinished drafts the overview shows; the total is counted separately. */
export const UNFINISHED_DRAFTS_SHOWN = 5;

/** One row of Unfinished drafts: a draft Job. */
export interface OverviewDraft {
  title: string;
  slug: string;
}

export interface Overview {
  /** False for a company with no Job of any status: New applications is replaced then. */
  hasJobs: boolean;
  newApplications: {
    /** At most `NEW_APPLICATIONS_SHOWN`, newest first. */
    items: OverviewApplication[];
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
