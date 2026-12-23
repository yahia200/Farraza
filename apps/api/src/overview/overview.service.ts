import { Injectable, NotFoundException } from '@nestjs/common';
import { canManageJobs } from '@repo/shared';
import type { Membership } from '../companies/company.js';
import {
  NEW_APPLICATIONS_SHOWN,
  type Overview,
  type OverviewApplication,
  UNFINISHED_DRAFTS_SHOWN,
  WAITING_FOR_RATING_SHOWN,
} from './overview.js';
import { OverviewRepository } from './overview.repository.js';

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
    const [items, total, hasJobs, unfinishedDrafts] = await Promise.all([
      this.overview.findNewApplications(query, NEW_APPLICATIONS_SHOWN),
      this.overview.countNewApplications(query),
      this.overview.hasJobs(companyId),
      // Unfinished drafts: only for those who manage Jobs.
      canManageJobs(membership.role)
        ? this.unfinishedDrafts(companyId)
        : undefined,
    ]);

    // Waiting for your rating: only for interviewers, without what New applications shows.
    const waitingForRating =
      membership.role === 'interviewer'
        ? await this.waitingForRating(companyId, membership.userId, items)
        : undefined;

    return {
      hasJobs,
      newApplications: { items, total },
      ...(waitingForRating && { waitingForRating }),
      ...(unfinishedDrafts && { unfinishedDrafts }),
    };
  }

  /** Skips what `shown` already lists, so each Application appears once on the page. */
  private async waitingForRating(
    companyId: string,
    userId: string,
    shown: OverviewApplication[],
  ) {
    const query = { companyId, userId, excludedIds: shown.map(({ id }) => id) };
    const [items, total] = await Promise.all([
      this.overview.findWaitingForRating(query, WAITING_FOR_RATING_SHOWN),
      this.overview.countWaitingForRating(query),
    ]);
    return { items, total };
  }

  private async unfinishedDrafts(companyId: string) {
    const [items, total] = await Promise.all([
      this.overview.findDrafts(companyId, UNFINISHED_DRAFTS_SHOWN),
      this.overview.countDrafts(companyId),
    ]);
    return { items, total };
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
