import { Injectable, NotFoundException } from '@nestjs/common';
import {
  canManageJobs,
  NEW_APPLICATIONS_COUNT_LIMIT,
  ruleReasonText,
  screeningDisplay,
  type NewApplicationsSort,
} from '@repo/shared';
import type { CallerMembership, Membership } from '../companies/company.js';
import {
  NEW_APPLICATIONS_PAGE_SIZE,
  NEW_APPLICATIONS_SHOWN,
  QUIET_AFTER_DAYS,
  QUIET_JOBS_SHOWN,
  RECENT_JOBS_SHOWN,
  UNFINISHED_DRAFTS_SHOWN,
  WAITING_FOR_RATING_SHOWN,
  type NewApplicationRecord,
  type NewApplicationRow,
  type NewApplicationsPage,
  type NewApplicationsQuery,
  type OpenJobActivity,
  type Overview,
  type OverviewApplication,
} from './overview.js';
import { OverviewRepository } from './overview.repository.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

/** The later of the date the Job was opened and its last Application. */
function lastActivityMs(job: OpenJobActivity): number {
  return Math.max(
    job.openedAt.getTime(),
    job.lastApplicationAt?.getTime() ?? 0,
  );
}

/** The Quiet jobs: nothing has happened for 14 days, the opening (or reopening) included. */
function findQuietJobs(openJobs: OpenJobActivity[]) {
  const quietSince = Date.now() - QUIET_AFTER_DAYS * DAY_IN_MS;
  return openJobs
    .filter((job) => lastActivityMs(job) <= quietSince)
    .sort((a, b) => lastActivityMs(a) - lastActivityMs(b));
}

/** A list shorter than its limit is all there is, so only a full one is counted. */
async function withTotal<T>(
  rows: Promise<T[]>,
  limit: number,
  count: () => Promise<number>,
) {
  const items = await rows;
  return { items, total: items.length < limit ? items.length : await count() };
}

/** Rejected outranks Flagged: one that is both is marked Rejected only. */
function toRow({
  status,
  flags,
  events,
  ...row
}: NewApplicationRecord): NewApplicationRow {
  if (status === 'rejected') {
    const { rejected } = screeningDisplay(events, flags);
    return {
      ...row,
      marker: { type: 'rejected', reasons: rejected.map(ruleReasonText) },
    };
  }
  return {
    ...row,
    marker: flags.length > 0 ? { type: 'flagged', flags } : null,
  };
}

/**
 * Decides which sections of the overview a role gets. Reading it has no policy:
 * CompanyMemberGuard is the access check, as for the board and the Application detail.
 */
@Injectable()
export class OverviewService {
  constructor(private readonly overview: OverviewRepository) {}

  async get(membership: CallerMembership): Promise<Overview> {
    const companyId = membership.company.id;
    const canManage = canManageJobs(membership.role);
    // The open Jobs, read once: the two Application lists filter on their ids, and the Job
    // sections are made of them.
    const openJobsRead = this.overview.findOpenJobs(companyId);
    const openJobIdsRead = openJobsRead.then((jobs) =>
      jobs.map(({ id }) => id),
    );
    const [{ items, total }, openJobs, openJobIds, hasJobs, unfinishedDrafts] =
      await Promise.all([
        // New applications: every role gets it.
        openJobIdsRead.then((ids) => this.unseenRowsAndTotal(membership, ids)),
        openJobsRead,
        openJobIdsRead,
        // An open Job answers it already.
        openJobsRead.then(
          (jobs) => jobs.length > 0 || this.overview.hasJobs(companyId),
        ),
        // Unfinished drafts: only for those who manage Jobs.
        canManage ? this.unfinishedDrafts(companyId) : undefined,
      ]);

    // Waiting for your rating: only for interviewers, without what New applications shows.
    const waitingForRating =
      membership.role === 'interviewer'
        ? await this.waitingForRating(
            companyId,
            membership.userId,
            openJobIds,
            items,
          )
        : undefined;

    // Quiet jobs: for Members who manage Jobs.
    const quiet = canManage ? findQuietJobs(openJobs) : undefined;
    const shownQuiet = quiet?.slice(0, QUIET_JOBS_SHOWN) ?? [];
    const quietJobs = quiet && {
      items: shownQuiet.map(({ title, slug }) => ({ title, slug })),
      total: quiet.length,
    };

    // Recent jobs: every role gets it, without the Jobs already showing under Quiet jobs.
    const shownAsQuiet = new Set(shownQuiet.map((job) => job.slug));
    const recentJobs = openJobs
      .filter((job) => !shownAsQuiet.has(job.slug))
      .sort((a, b) => lastActivityMs(b) - lastActivityMs(a))
      .slice(0, RECENT_JOBS_SHOWN)
      .map(({ id: _id, ...job }) => job);

    return {
      hasJobs,
      newApplications: { items: items.map(toRow), total },
      ...(waitingForRating && { waitingForRating }),
      recentJobs,
      ...(quietJobs && { quietJobs }),
      ...(unfinishedDrafts && { unfinishedDrafts }),
    };
  }

  /**
   * All of the Member's New applications, a page at a time, for "Show all". `after` is the id
   * of the last row already shown. Newest first, or by Job title with `sort`.
   */
  async newApplications(
    membership: CallerMembership,
    after?: string,
    sort?: NewApplicationsSort,
  ): Promise<NewApplicationsPage> {
    const openJobIds = await this.overview.findOpenJobIds(
      membership.company.id,
    );
    const rows = await this.overview.findNewApplications(
      this.unseenBy(membership, openJobIds),
      // One more than a page, to know whether another page follows.
      NEW_APPLICATIONS_PAGE_SIZE + 1,
      after,
      sort,
    );
    const shown = rows.slice(0, NEW_APPLICATIONS_PAGE_SIZE);
    return {
      items: shown.map(toRow),
      nextCursor:
        rows.length > shown.length ? shown[shown.length - 1]!.id : null,
    };
  }

  /**
   * Which Applications are New to this Member: the same rule for the overview and "Show all".
   * The membership is the one CompanyMemberGuard read for this request, so it is not read again.
   */
  private unseenBy(
    { id, company, role, applicationsSeenBefore }: CallerMembership,
    openJobIds: string[],
  ): NewApplicationsQuery {
    return {
      companyId: company.id,
      membershipId: id,
      submittedAfter: applicationsSeenBefore,
      // Everyone but interviewers, so that a wrong Screening rule gets noticed.
      includeAutoRejected: role !== 'interviewer',
      openJobIds,
    };
  }

  private unseenRowsAndTotal(
    membership: CallerMembership,
    openJobIds: string[],
  ) {
    const query = this.unseenBy(membership, openJobIds);
    return withTotal(
      this.overview.findNewApplications(query, NEW_APPLICATIONS_SHOWN),
      NEW_APPLICATIONS_SHOWN,
      () =>
        this.overview.countNewApplicationsUpTo(
          query,
          NEW_APPLICATIONS_COUNT_LIMIT,
        ),
    );
  }

  /** Skips what `shown` already lists, so each Application appears once on the page. */
  private async waitingForRating(
    companyId: string,
    userId: string,
    openJobIds: string[],
    shown: OverviewApplication[],
  ) {
    // Looked up first, so that only the Applications in those Stages are read.
    const interviewStageIds = await this.overview.findInterviewStageIds(
      companyId,
      openJobIds,
    );
    if (interviewStageIds.length === 0) return { items: [], total: 0 };
    const query = {
      companyId,
      userId,
      interviewStageIds,
      excludedIds: shown.map(({ id }) => id),
    };
    return withTotal(
      this.overview.findWaitingForRating(query, WAITING_FOR_RATING_SHOWN),
      WAITING_FOR_RATING_SHOWN,
      () => this.overview.countWaitingForRating(query),
    );
  }

  private unfinishedDrafts(companyId: string) {
    return withTotal(
      this.overview.findDrafts(companyId, UNFINISHED_DRAFTS_SHOWN),
      UNFINISHED_DRAFTS_SHOWN,
      () => this.overview.countDrafts(companyId),
    );
  }

  /** "Mark all as seen": everything submitted up to now counts as seen by this Member. */
  async markAllSeen(membership: Membership): Promise<void> {
    const marked = await this.overview.markAllSeen(
      membership.company.id,
      membership.userId,
      new Date(),
    );
    // The guard found the membership a moment ago; it was removed since.
    if (!marked) {
      throw new NotFoundException();
    }
  }
}
