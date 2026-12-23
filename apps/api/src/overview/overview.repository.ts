import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  NewApplicationsQuery,
  OpenJobActivity,
  OverviewApplication,
  OverviewDraft,
  OverviewViewer,
  WaitingForRatingQuery,
} from './overview.js';

function toOverviewApplication(row: {
  id: string;
  submittedAt: Date;
  candidate: { name: string };
  job: { title: string; slug: string };
}): OverviewApplication {
  return {
    id: row.id,
    submittedAt: row.submittedAt,
    candidate: { name: row.candidate.name },
    job: { title: row.job.title, slug: row.job.slug },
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
  ): Promise<OverviewApplication[]> {
    const rows = await this.unseen(query)
      .select('id', 'submittedAt')
      .include('candidate')
      .include('job')
      .orderBy([
        (application) => application.submittedAt.desc(),
        (application) => application.id.desc(),
      ])
      .limit(limit)
      .all();
    return rows.map(toOverviewApplication);
  }

  async countNewApplications(query: NewApplicationsQuery): Promise<number> {
    const { total } = await this.unseen(query).aggregate((aggregate) => ({
      total: aggregate.count(),
    }));
    return total;
  }

  /** Whether the company has a Job of any status. */
  async hasJobs(companyId: string): Promise<boolean> {
    const row = await this.prisma.db.orm.public.Job.select('id')
      .where({ companyId })
      .first();
    return row !== null;
  }

  /** Up to `limit` of the company's draft Jobs, newest first (the id breaks ties). */
  async findDrafts(companyId: string, limit: number): Promise<OverviewDraft[]> {
    const rows = await this.drafts(companyId)
      .select('title', 'slug')
      .orderBy([(job) => job.createdAt.desc(), (job) => job.id.desc()])
      .limit(limit)
      .all();
    return rows.map(({ title, slug }) => ({ title, slug }));
  }

  async countDrafts(companyId: string): Promise<number> {
    const { total } = await this.drafts(companyId).aggregate((aggregate) => ({
      total: aggregate.count(),
    }));
    return total;
  }

  private drafts(companyId: string) {
    return this.prisma.db.orm.public.Job.where({ companyId, status: 'draft' });
  }

  /** Up to `limit` of them, oldest submitted first (the id breaks ties). */
  async findWaitingForRating(
    query: WaitingForRatingQuery,
    limit: number,
  ): Promise<OverviewApplication[]> {
    const rows = await this.waitingForRating(query)
      .select('id', 'submittedAt')
      .include('candidate')
      .include('job')
      .orderBy([
        (application) => application.submittedAt.asc(),
        (application) => application.id.asc(),
      ])
      .limit(limit)
      .all();
    return rows.map(toOverviewApplication);
  }

  async countWaitingForRating(query: WaitingForRatingQuery): Promise<number> {
    const { total } = await this.waitingForRating(query).aggregate(
      (aggregate) => ({ total: aggregate.count() }),
    );
    return total;
  }

  /** `WaitingForRatingQuery` as a filter; the rows and the count share it. */
  private waitingForRating({
    companyId,
    userId,
    excludedIds,
  }: WaitingForRatingQuery) {
    return this.prisma.db.orm.public.Application.where({
      companyId,
      status: 'active',
    })
      .where((application) =>
        application.job.some((job) => job.status.eq('open')),
      )
      .where((application) =>
        application.stage.some((stage) => stage.publicLabel.eq('interview')),
      )
      .where((application) =>
        application.ratings.none((rating) => rating.userId.eq(userId)),
      )
      .where((application) => application.id.notIn(excludedIds));
  }

  /**
   * The company's open Jobs, each with when its newest Application (of any status) was submitted:
   * one query for the Jobs and one grouped query for all their dates. In no particular order.
   */
  async findOpenJobs(companyId: string): Promise<OpenJobActivity[]> {
    const jobs = await this.prisma.db.orm.public.Job.select(
      'id',
      'title',
      'slug',
      'openedAt',
      'createdAt',
    )
      .where({ companyId, status: 'open' })
      .all();
    if (jobs.length === 0) return [];

    const rows = await this.prisma.db.orm.public.Application.where({
      companyId,
    })
      .where((application) => application.jobId.in(jobs.map((job) => job.id)))
      .groupBy('jobId')
      .aggregate((aggregate) => ({
        lastApplicationAt: aggregate.max('submittedAt'),
      }));
    const lastByJob = new Map(
      rows.map((row) => [row.jobId, row.lastApplicationAt]),
    );

    return jobs.map((job) => ({
      title: job.title,
      slug: job.slug,
      // Opening a Job always sets `opened_at`; the column is only nullable for drafts.
      openedAt: job.openedAt ?? job.createdAt,
      lastApplicationAt: lastByJob.get(job.id) ?? null,
    }));
  }

  /**
   * One Member's Unseen Applications: active, on an open Job, submitted after `submittedAfter`,
   * with no `application_views` row for this membership. The rows and the count share it.
   */
  private unseen({
    companyId,
    membershipId,
    submittedAfter,
  }: NewApplicationsQuery) {
    return this.prisma.db.orm.public.Application.where({
      companyId,
      status: 'active',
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
