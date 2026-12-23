import type { ScreeningFlag } from '@repo/shared';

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
  /** Whether Applications a Screening rule rejected are listed too, or only active ones. */
  includeAutoRejected: boolean;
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

/** A New application as the repository reads it: what the service needs to choose the marker. */
export interface NewApplicationRecord extends OverviewApplication {
  /** `rejected` here always means rejected by a Screening rule and not moved since. */
  status: 'active' | 'rejected';
  /** The `auto_rejected` events of a rejected one; `[]` on an active one. */
  events: { type: string; data: unknown }[];
  /** The flag-outcome rules that fired at submit (`applications.flags`); `[]` for none. */
  flags: ScreeningFlag[];
}

export interface Overview {
  newApplications: {
    /** At most `NEW_APPLICATIONS_SHOWN`, newest first. */
    items: NewApplicationRow[];
    /** All of them, not only the ones in `items`. */
    total: number;
  };
}
