import { Injectable } from '@nestjs/common';
import type { ScreeningFlag } from '@repo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  NewApplicationRecord,
  NewApplicationsQuery,
  OverviewViewer,
} from './overview.js';

function toNewApplicationRecord(
  row: {
    id: string;
    submittedAt: Date;
    status: string;
    flags: unknown;
    candidate: { name: string };
    job: { title: string; slug: string };
  },
  events: { type: string; data: unknown }[],
): NewApplicationRecord {
  return {
    id: row.id,
    submittedAt: row.submittedAt,
    candidate: { name: row.candidate.name },
    job: { title: row.job.title, slug: row.job.slug },
    // The query lets no other status through.
    status: row.status === 'rejected' ? 'rejected' : 'active',
    flags: row.flags as ScreeningFlag[],
    events,
  };
}

@Injectable()
export class OverviewRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findViewer(
    companyId: string,
    userId: string,
  ): Promise<OverviewViewer | null> {
    const row = await this.prisma.db.orm.public.Membership.select(
      'id',
      'applicationsSeenBefore',
    )
      .where({ companyId, userId })
      .first();
    return row
      ? {
          membershipId: row.id,
          applicationsSeenBefore: row.applicationsSeenBefore,
        }
      : null;
  }

  /**
   * Moves the membership's `applications_seen_before`, false if the user is no longer a member.
   */
  async markAllSeen(
    companyId: string,
    userId: string,
    seenBefore: Date,
  ): Promise<boolean> {
    const updated = await this.prisma.db.orm.public.Membership.where({
      companyId,
      userId,
    }).updateAndCount({ applicationsSeenBefore: seenBefore });
    return updated > 0;
  }

  /** Up to `limit` of the Unseen Applications, newest first (the id breaks ties). */
  async findNewApplications(
    query: NewApplicationsQuery,
    limit: number,
  ): Promise<NewApplicationRecord[]> {
    const rows = await this.unseen(query)
      .select('id', 'submittedAt', 'status', 'flags')
      .include('candidate')
      .include('job')
      .orderBy([
        (application) => application.submittedAt.desc(),
        (application) => application.id.desc(),
      ])
      .limit(limit)
      .all();
    const events = await this.findAutoRejections(
      query.companyId,
      rows.filter((row) => row.status === 'rejected').map((row) => row.id),
    );
    return rows.map((row) =>
      toNewApplicationRecord(
        row,
        events.filter((event) => event.applicationId === row.id),
      ),
    );
  }

  /** The events that say which reject rules fired, read once for a whole list of rows. */
  private async findAutoRejections(
    companyId: string,
    applicationIds: string[],
  ) {
    if (applicationIds.length === 0) return [];
    return this.prisma.db.orm.public.ApplicationEvent.select(
      'applicationId',
      'type',
      'data',
    )
      .where({ companyId, type: 'auto_rejected' })
      .where((event) => event.applicationId.in(applicationIds))
      .all();
  }

  async countNewApplications(query: NewApplicationsQuery): Promise<number> {
    const { total } = await this.unseen(query).aggregate((aggregate) => ({
      total: aggregate.count(),
    }));
    return total;
  }

  /**
   * One Member's Unseen Applications: on an open Job, submitted after `submittedAfter`, with no
   * `application_views` row for this membership, and active or (with `includeAutoRejected`) still
   * where a Screening rule put them. The rows and the count share it.
   */
  private unseen({
    companyId,
    membershipId,
    submittedAfter,
    includeAutoRejected,
  }: NewApplicationsQuery) {
    // An EXISTS built with the SQL builder, because Application has no `events` relation to
    // filter through (`fns.exists`: the ORM's `where` callback takes a subquery of `db.sql`).
    const events = this.prisma.db.sql.public.application_events;
    return this.prisma.db.orm.public.Application.where({ companyId })
      .where((application, { fns }) => {
        const active = application.status.eq('active');
        if (!includeAutoRejected) return active;
        const eventOfType = (type: 'auto_rejected' | 'rejected') =>
          events
            .select('id')
            .where((event, f) =>
              f.and(
                f.eq(event.company_id, companyId),
                f.eq(event.application_id, application.id),
                f.eq(event.type, type),
              ),
            );
        // A move by hand to Rejected writes a `rejected` event, which the submit never does. So
        // one that was moved back and then rejected by a colleague is not listed again.
        return fns.or(
          active,
          fns.and(
            application.status.eq('rejected'),
            fns.exists(eventOfType('auto_rejected')),
            fns.notExists(eventOfType('rejected')),
          ),
        );
      })
      .where((application) => application.submittedAt.gt(submittedAfter))
      .where((application) =>
        application.job.some((job) => job.status.eq('open')),
      )
      .where((application) =>
        application.views.none((view) => view.membershipId.eq(membershipId)),
      );
  }
}
