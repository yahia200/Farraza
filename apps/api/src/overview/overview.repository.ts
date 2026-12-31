import { Injectable } from '@nestjs/common';
import type { NewApplicationsSort, ScreeningFlag } from '@repo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  NewApplicationRecord,
  NewApplicationsQuery,
  OpenJob,
  OverviewApplication,
  OverviewDraft,
  WaitingForRatingQuery,
} from './overview.js';

function toOverviewApplication(row: {
  id: string;
  submittedAt: Date;
  // A refined to-one include is typed nullable; both foreign keys are required.
  candidate: { name: string } | null;
  job: { title: string; slug: string } | null;
}): OverviewApplication {
  return {
    id: row.id,
    submittedAt: row.submittedAt,
    candidate: { name: row.candidate!.name },
    job: { title: row.job!.title, slug: row.job!.slug },
  };
}

function toNewApplicationRecord(
  row: Parameters<typeof toOverviewApplication>[0] & {
    status: string;
    flags: unknown;
  },
  events: { type: string; data: unknown }[],
): NewApplicationRecord {
  return {
    ...toOverviewApplication(row),
    // The query lets no other status through.
    status: row.status === 'rejected' ? 'rejected' : 'active',
    flags: row.flags as ScreeningFlag[],
    events,
  };
}

@Injectable()
export class OverviewRepository {
  constructor(private readonly prisma: PrismaService) {}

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

  /**
   * Moves the same mark, but never back: the UPDATE itself checks that the new time is later, as a
   * "Mark all as seen" in another tab can come in between.
   */
  async moveSeenBeforeForward(
    companyId: string,
    userId: string,
    seenBefore: Date,
  ): Promise<void> {
    await this.prisma.db.orm.public.Membership.where({ companyId, userId })
      .where((membership) => membership.applicationsSeenBefore.lt(seenBefore))
      .updateAndCount({ applicationsSeenBefore: seenBefore });
  }

  /**
   * Up to `limit` of the Unseen Applications, newest first (the id breaks ties), or with `sort` by
   * Job title and newest first within one. With `after`, only those listed below that Application,
   * which need not be Unseen any more.
   */
  async findNewApplications(
    query: NewApplicationsQuery,
    limit: number,
    after?: string,
    sort?: NewApplicationsSort,
  ): Promise<NewApplicationRecord[]> {
    // Sorted by Job, the next rows start from the cursor row's Job title; else from its time.
    const lastTitle =
      sort !== undefined && after !== undefined
        ? await this.jobTitleOf(query.companyId, after)
        : undefined;
    const lastSubmittedAt =
      sort === undefined && after !== undefined
        ? await this.submittedAtOf(query.companyId, after)
        : undefined;
    // No such Application: nothing is listed below it.
    if (lastTitle === null || lastSubmittedAt === null) return [];
    // The database reads the cursor row's `submitted_at` and `id` and compares them itself: the
    // column keeps microseconds and a `Date` only milliseconds, so a time sent back by the caller
    // would skip or repeat rows. It is the table's EXISTS over itself, hence the alias.
    const last = this.prisma.db.sql.public.applications.as('last_shown');
    const rows = await this.unseen(query)
      // Where to start reading `applications_unseen_idx`. Postgres can't take that from the EXISTS
      // below, so it would walk past everyone already opened. 1 ms later than the cursor row,
      // because a `Date` drops its microseconds: the EXISTS still decides exactly.
      .with(
        (unseen) =>
          lastSubmittedAt !== undefined &&
          unseen.where((application) =>
            application.submittedAt.lt(new Date(lastSubmittedAt.getTime() + 1)),
          ),
      )
      .with(
        (unseen) =>
          after !== undefined &&
          unseen.where((application, { fns }) => {
            const older = fns.exists(
              last
                .select('id')
                .where((row, f) =>
                  f.and(
                    f.eq(row.company_id, query.companyId),
                    f.eq(row.id, after),
                    f.or(
                      f.lt(application.submittedAt, row.submitted_at),
                      f.and(
                        f.eq(application.submittedAt, row.submitted_at),
                        f.lt(application.id, row.id),
                      ),
                    ),
                  ),
                ),
            );
            if (lastTitle === undefined) return older;
            return fns.or(
              application.job.some((job) =>
                sort === 'job_asc'
                  ? job.title.gt(lastTitle)
                  : job.title.lt(lastTitle),
              ),
              fns.and(
                application.job.some((job) => job.title.eq(lastTitle)),
                older,
              ),
            );
          }),
      )
      .select('id', 'submittedAt', 'status', 'flags')
      .include('candidate', (candidate) => candidate.select('name'))
      .include('job', (job) => job.select('title', 'slug'))
      // The Job order first, as `orderBy` calls add up. `asc()` on a to-one relation's field: the
      // skill's queries-postgres.md, "Ordering by a relation".
      .with(
        (unseen) =>
          sort !== undefined &&
          unseen.orderBy((application) =>
            sort === 'job_asc'
              ? application.job.title.asc()
              : application.job.title.desc(),
          ),
      )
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

  /** When an Application was submitted, null if the company has no such Application. */
  async submittedAtOf(
    companyId: string,
    applicationId: string,
  ): Promise<Date | null> {
    const row = await this.prisma.db.orm.public.Application.select(
      'submittedAt',
    )
      .where({ companyId, id: applicationId })
      .first();
    return row?.submittedAt ?? null;
  }

  /** The title of an Application's Job, null if the company has no such Application. */
  private async jobTitleOf(
    companyId: string,
    applicationId: string,
  ): Promise<string | null> {
    const row = await this.prisma.db.orm.public.Application.where({
      companyId,
      id: applicationId,
    })
      .select('id')
      .include('job', (job) => job.select('title'))
      .first();
    return row?.job!.title ?? null;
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

  /**
   * How many Unseen Applications there are, counting no further than `upTo`. It selects ids under a
   * LIMIT instead of `count(*)`, which would read every one of them. Newest first, because a Member
   * has usually seen the older ones, and the index would walk past all of them first.
   */
  async countNewApplicationsUpTo(
    query: NewApplicationsQuery,
    upTo: number,
  ): Promise<number> {
    const rows = await this.unseen(query)
      .select('id')
      .orderBy([
        (application) => application.submittedAt.desc(),
        (application) => application.id.desc(),
      ])
      .limit(upTo)
      .all();
    return rows.length;
  }

  /**
   * The ids the Unseen filter lists Applications of. Read first and passed as values, so that the
   * filter is checked inside the company's index instead of joining `jobs`.
   */
  async findOpenJobIds(companyId: string): Promise<string[]> {
    const jobs = await this.prisma.db.orm.public.Job.select('id')
      .where({ companyId, status: 'open' })
      .all();
    return jobs.map((job) => job.id);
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

  /** The ids of those Jobs' Stages whose public label is `interview`. */
  async findInterviewStageIds(
    companyId: string,
    openJobIds: string[],
  ): Promise<string[]> {
    if (openJobIds.length === 0) return [];
    const stages = await this.prisma.db.orm.public.Stage.select('id')
      .where({ companyId, publicLabel: 'interview' })
      .where((stage) => stage.jobId.in(openJobIds))
      .all();
    return stages.map((stage) => stage.id);
  }

  /** Up to `limit` of them, oldest submitted first (the id breaks ties). */
  async findWaitingForRating(
    query: WaitingForRatingQuery,
    limit: number,
  ): Promise<OverviewApplication[]> {
    const rows = await this.waitingForRating(query)
      .select('id', 'submittedAt')
      .include('candidate', (candidate) => candidate.select('name'))
      .include('job', (job) => job.select('title', 'slug'))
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

  /**
   * `WaitingForRatingQuery` as a filter; the rows and the count share it. There is no filter on
   * the Job: an Application's Stage is one of its Job's, and the ids are of open Jobs only.
   */
  private waitingForRating({
    companyId,
    userId,
    interviewStageIds,
    excludedIds,
  }: WaitingForRatingQuery) {
    return this.prisma.db.orm.public.Application.where({
      companyId,
      status: 'active',
    })
      .where((application) => application.stageId.in(interviewStageIds))
      .where((application) =>
        application.ratings.none((rating) => rating.userId.eq(userId)),
      )
      .where((application) => application.id.notIn(excludedIds));
  }

  /**
   * The company's open Jobs, each with its stored `last_application_at`, which can lag the newest
   * Application by up to 12 hours (`lastApplicationStaleBefore`). In no particular order.
   */
  async findOpenJobs(companyId: string): Promise<OpenJob[]> {
    const jobs = await this.prisma.db.orm.public.Job.select(
      'id',
      'title',
      'slug',
      'openedAt',
      'createdAt',
      'lastApplicationAt',
    )
      .where({ companyId, status: 'open' })
      .all();
    return jobs.map((job) => ({
      id: job.id,
      title: job.title,
      slug: job.slug,
      // Opening a Job always sets `opened_at`; the column is only nullable for drafts.
      openedAt: job.openedAt ?? job.createdAt,
      lastApplicationAt: job.lastApplicationAt,
    }));
  }

  /**
   * Which of these Jobs hold at least `limit` Applications, whatever their status, in one statement: the
   * same query as `JobsRepository.findJobIdsHolding` for the job list.
   */
  async findJobIdsHolding(
    companyId: string,
    jobIds: string[],
    limit: number,
  ): Promise<Set<string>> {
    if (jobIds.length === 0) return new Set();
    const rows = await this.prisma.db.orm.public.Application.where({
      companyId,
    })
      .where((application) => application.jobId.in(jobIds))
      .groupBy('jobId')
      .having((having) => having.count().gte(limit))
      .aggregate((aggregate) => ({ held: aggregate.count() }));
    return new Set(rows.map((row) => row.jobId));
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
    openJobIds,
  }: NewApplicationsQuery) {
    return this.prisma.db.orm.public.Application.where({ companyId })
      .where((application, { fns }) => {
        const active = application.status.eq('active');
        if (!includeAutoRejected) return active;
        return fns.or(active, application.screeningRejected.eq(true));
      })
      .where((application) => application.submittedAt.gt(submittedAfter))
      .where((application) => application.jobId.in(openJobIds))
      .where((application) =>
        application.views.none((view) => view.membershipId.eq(membershipId)),
      );
  }
}
