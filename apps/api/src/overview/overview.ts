// The company overview (.scratch/dashboard-overview/spec.md). One response holds every section a
// role gets; a section the role doesn't get, or that a later ticket adds, is its own key.

/** How many rows of New applications the overview shows; the total is counted separately. */
export const NEW_APPLICATIONS_SHOWN = 5;

/** How many Jobs Recent jobs shows. */
export const RECENT_JOBS_SHOWN = 3;

/** How many rows of Quiet jobs the overview shows. */
export const QUIET_JOBS_SHOWN = 5;

/** An open Job is quiet after this many days with no Application (GLOSSARY.md, "Quiet job"). */
export const QUIET_AFTER_DAYS = 14;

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

/** An open Job and when something last happened on it: the source of the Job sections. */
export interface OpenJobActivity {
  title: string;
  slug: string;
  /** When it was last opened: reopening moves it. */
  openedAt: Date;
  /** When its newest Application was submitted, whatever became of it. */
  lastApplicationAt: Date | null;
}

export interface Overview {
  /** At most `RECENT_JOBS_SHOWN` open Jobs, the one with the latest activity first. */
  recentJobs: OpenJobActivity[];
  /** Only for Members who manage Jobs. */
  quietJobs?: {
    /** At most `QUIET_JOBS_SHOWN`, the longest quiet first. */
    items: Pick<OpenJobActivity, 'title' | 'slug'>[];
    /** All of them, not only the ones in `items`. */
    total: number;
  };
  newApplications: {
    /** At most `NEW_APPLICATIONS_SHOWN`, newest first. */
    items: OverviewApplication[];
    /** All of them, not only the ones in `items`. */
    total: number;
  };
}
