import { Injectable, NotFoundException } from '@nestjs/common';
import { ruleReasonText, screeningDisplay } from '@repo/shared';
import type { Membership } from '../companies/company.js';
import {
  NEW_APPLICATIONS_SHOWN,
  type NewApplicationRecord,
  type NewApplicationRow,
  type Overview,
} from './overview.js';
import { OverviewRepository } from './overview.repository.js';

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
      // Everyone but interviewers, so that a wrong Screening rule gets noticed.
      includeAutoRejected: membership.role !== 'interviewer',
    };
    const [items, total] = await Promise.all([
      this.overview.findNewApplications(query, NEW_APPLICATIONS_SHOWN),
      this.overview.countNewApplications(query),
    ]);
    return { newApplications: { items: items.map(toRow), total } };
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
