import { Injectable, NotFoundException } from '@nestjs/common';
import { canManageJobs } from '@repo/shared';
import type { Membership } from '../companies/company.js';
import {
  NEW_APPLICATIONS_SHOWN,
  QUIET_AFTER_DAYS,
  QUIET_JOBS_SHOWN,
  RECENT_JOBS_SHOWN,
  type OpenJobActivity,
  type Overview,
} from './overview.js';
import { OverviewRepository } from './overview.repository.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

/** The later of the date the Job was opened and its last Application. */
function lastActivityAt(job: OpenJobActivity): number {
  return Math.max(
    job.openedAt.getTime(),
    job.lastApplicationAt?.getTime() ?? 0,
  );
}

/** The Quiet jobs: nothing has happened for 14 days, the opening (or reopening) included. */
function findQuietJobs(openJobs: OpenJobActivity[]) {
  const quietSince = Date.now() - QUIET_AFTER_DAYS * DAY_IN_MS;
  return openJobs
    .filter((job) => lastActivityAt(job) <= quietSince)
    .sort((a, b) => lastActivityAt(a) - lastActivityAt(b));
}

/**
 * Decides which sections of the overview a role gets. Reading it has no policy:
 * CompanyMemberGuard is the access check, as for the board and the Application detail.
 */
@Injectable()
export class OverviewService {
  constructor(private readonly overview: OverviewRepository) {}

  async get(membership: Membership): Promise<Overview> {
    const companyId = membership.company.id;
    const viewer = await this.overview.findViewer(companyId, membership.userId);
    // The guard found the membership a moment ago; it was removed since.
    if (!viewer) {
      throw new NotFoundException();
    }

    // New applications: every role gets it.
    const query = {
      companyId,
      membershipId: viewer.membershipId,
      submittedAfter: viewer.applicationsSeenBefore,
    };
    const [items, total, openJobs] = await Promise.all([
      this.overview.findNewApplications(query, NEW_APPLICATIONS_SHOWN),
      this.overview.countNewApplications(query),
      this.overview.findOpenJobs(companyId),
    ]);

    // Quiet jobs: for Members who manage Jobs.
    const quiet = canManageJobs(membership.role)
      ? findQuietJobs(openJobs)
      : undefined;
    const shownQuiet = quiet?.slice(0, QUIET_JOBS_SHOWN) ?? [];
    const quietJobs = quiet && {
      items: shownQuiet.map(({ title, slug }) => ({ title, slug })),
      total: quiet.length,
    };

    // Recent jobs: every role gets it, without the Jobs already showing under Quiet jobs.
    const shownAsQuiet = new Set(shownQuiet.map((job) => job.slug));
    const recentJobs = openJobs
      .filter((job) => !shownAsQuiet.has(job.slug))
      .sort((a, b) => lastActivityAt(b) - lastActivityAt(a))
      .slice(0, RECENT_JOBS_SHOWN);

    return { newApplications: { items, total }, recentJobs, quietJobs };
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
