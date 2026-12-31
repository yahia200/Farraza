import type { PrismaService } from '../prisma/prisma.service.js';

// What counts towards the Application limit and the Edit limit, written once: every Application of the
// Job, whatever its status (a rejected one still counts, so the number never goes down). Called by the
// repositories that need it (`JobsRepository`, `ApplicationsRepository`, `OverviewRepository`), never by a
// service.

/**
 * How many Applications the Job holds, counting no further than `upTo`. It selects ids under a LIMIT
 * instead of `count(*)`, which would read every Application of the Job.
 */
export async function countApplicationsUpTo(
  db: PrismaService['db'],
  companyId: string,
  jobId: string,
  upTo: number,
): Promise<number> {
  const rows = await db.orm.public.Application.where({ companyId, jobId })
    .select('id')
    .limit(upTo)
    .all();
  return rows.length;
}

/**
 * Which of these Jobs hold at least `limit` Applications: one statement for all of them (`GROUP BY
 * job_id HAVING`). Unlike `countApplicationsUpTo` it reads every Application of these Jobs, which the
 * Application limit keeps few.
 */
export async function findJobIdsHolding(
  db: PrismaService['db'],
  companyId: string,
  jobIds: string[],
  limit: number,
): Promise<Set<string>> {
  if (jobIds.length === 0) return new Set();
  const rows = await db.orm.public.Application.where({ companyId })
    .where((application) => application.jobId.in(jobIds))
    .groupBy('jobId')
    .having((having) => having.count().gte(limit))
    .aggregate((aggregate) => ({ held: aggregate.count() }));
  return new Set(rows.map((row) => row.jobId));
}
