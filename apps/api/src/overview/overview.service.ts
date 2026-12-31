import { Injectable, NotFoundException } from '@nestjs/common';
import {
  APPLICATION_LIMIT,
  canManageJobs,
  NEW_APPLICATIONS_COUNT_LIMIT,
  NEW_APPLICATIONS_SHOWN,
  ruleReasonText,
  screeningDisplay,
} from '@repo/shared';
import type { CallerMembership, Membership } from '../companies/company.js';
import {
  QUIET_AFTER_DAYS,
  QUIET_JOBS_SHOWN,
  RECENT_JOBS_SHOWN,
  UNFINISHED_DRAFTS_SHOWN,
  WAITING_FOR_RATING_SHOWN,
  type NewApplicationRecord,
  type NewApplicationRow,
  type NewApplicationRows,
  type NewApplicationsQuery,
  type NextNewApplications,
  type OpenJob,
  type OpenJobActivity,
  type Overview,
  type OverviewApplication,
  type OverviewApplications,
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

/**
 * The Jobs on which nothing has happened for 14 days, the opening (or reopening) included. They are
 * Quiet unless they are full.
 */
function withoutActivity(openJobs: OpenJob[]) {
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
    const [applications, openJobs, quiet, hasJobs, unfinishedDrafts] =
      await Promise.all([
        openJobsRead.then((jobs) =>
          this.applicationLists(
            membership,
            jobs.map(({ id }) => id),
          ),
        ),
        openJobsRead,
        // Quiet jobs: for Members who manage Jobs.
        canManage
          ? openJobsRead.then((jobs) => this.quietJobs(companyId, jobs))
          : undefined,
        // An open Job answers it already.
        openJobsRead.then(
          (jobs) => jobs.length > 0 || this.overview.hasJobs(companyId),
        ),
        // Unfinished drafts: only for those who manage Jobs.
        canManage ? this.unfinishedDrafts(companyId) : undefined,
      ]);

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
      ...applications,
      recentJobs,
      ...(quietJobs && { quietJobs }),
      ...(unfinishedDrafts && { unfinishedDrafts }),
    };
  }

  /** Only the two Application lists of the overview, to read them again without the rest. */
  async applications(
    membership: CallerMembership,
  ): Promise<OverviewApplications> {
    return this.applicationLists(
      membership,
      await this.overview.findOpenJobIds(membership.company.id),
    );
  }

  /** The New applications listed below `after`: whoever takes the place of those opened. */
  async newApplications(
    membership: CallerMembership,
    { after, limit, sort }: NextNewApplications,
  ): Promise<NewApplicationRows> {
    const openJobIds = await this.overview.findOpenJobIds(
      membership.company.id,
    );
    const rows = await this.overview.findNewApplications(
      this.unseenBy(membership, openJobIds),
      limit,
      after,
      sort,
    );
    return { items: rows.map(toRow) };
  }

  /**
   * The end of a review, which listed no one newer than `newestId`. Returns who is Unseen by now,
   * changing nothing. With nobody left, everything up to `newestId` counts as seen, so that later
   * reads start after the people reviewed instead of walking past each one. Not up to the current
   * time, as `markAllSeen`: someone applying at this moment would count as seen.
   */
  async finishReview(
    membership: CallerMembership,
    newestId: string,
  ): Promise<NewApplicationRows> {
    const companyId = membership.company.id;
    const newestSubmittedAt = await this.overview.submittedAtOf(
      companyId,
      newestId,
    );
    if (!newestSubmittedAt) throw new NotFoundException();
    const left = await this.newApplications(membership, {
      limit: NEW_APPLICATIONS_SHOWN,
    });
    if (left.items.length === 0) {
      await this.overview.moveSeenBeforeForward(
        companyId,
        membership.userId,
        newestSubmittedAt,
      );
    }
    return left;
  }

  private async applicationLists(
    membership: CallerMembership,
    openJobIds: string[],
  ): Promise<OverviewApplications> {
    // New applications: every role gets it.
    const { items, total } = await this.unseenRowsAndTotal(
      membership,
      openJobIds,
    );
    const newApplications = { items: items.map(toRow), total };
    // Waiting for your rating: only for interviewers, without what New applications shows.
    if (membership.role !== 'interviewer') return { newApplications };
    const waitingForRating = await this.waitingForRating(
      membership.company.id,
      membership.userId,
      openJobIds,
      items,
    );
    return { newApplications, waitingForRating };
  }

  /**
   * Which Applications are New to this Member: one rule for every read of them.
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

  /**
   * The Quiet jobs, longest quiet first. A full Job is quiet for a reason nobody can change, so it is
   * never one; only the Jobs that would be listed are looked up.
   */
  private async quietJobs(companyId: string, openJobs: OpenJob[]) {
    const inactive = withoutActivity(openJobs);
    const full = await this.overview.findJobIdsHolding(
      companyId,
      inactive.map(({ id }) => id),
      APPLICATION_LIMIT,
    );
    return inactive.filter(({ id }) => !full.has(id));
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
