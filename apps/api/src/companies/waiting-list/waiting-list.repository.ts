import { Injectable } from '@nestjs/common';
import type { WaitingListEntry } from '@repo/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Someone on the Waiting list, as the command that lets people in sees them. */
export interface WaitingListPerson {
  userId: string;
  email: string;
  joinedAt: Date;
}

@Injectable()
export class WaitingListRepository {
  constructor(private readonly prisma: PrismaService) {}

  private get entries() {
    return this.prisma.db.orm.public.WaitingListEntry;
  }

  /**
   * Adds the User, or finds them there: the same answer either way, with the date they first joined.
   * One statement on the primary key, so two calls at once settle on one row, and the empty `update`
   * returns the row that is there (`upsert` in `orm-client.d.mts` of `@prisma/orm-family-sql`).
   */
  async join(userId: string): Promise<WaitingListEntry<Date>> {
    const { joinedAt } = await this.entries.upsert({ create: { userId }, update: {}, conflictOn: ['userId'] });
    return { joinedAt };
  }

  /** Whether the User ever joined. */
  async has(userId: string): Promise<boolean> {
    return (await this.entries.select('userId').where({ userId }).first()) !== null;
  }

  /** Whether a place is reserved for the User. */
  async isLetIn(userId: string): Promise<boolean> {
    const letIn = this.entries.select('userId').where({ userId }).where((entry) => entry.letInAt.isNotNull());
    return (await letIn.first()) !== null;
  }

  /** Who waits for a place, longest first, without anyone who is an Owner by now. */
  async waiting(limit: number): Promise<WaitingListPerson[]> {
    const rows = await this.withoutOwners()
      .where((entry) => entry.letInAt.isNull())
      .limit(limit)
      .all();
    return rows.map(toPerson);
  }

  /**
   * Reserves a place for whoever waits longest, or null when nobody does. The update carries the
   * condition, so when another run took the same person first it changes nothing, and this one goes
   * on to the next.
   */
  async letInNext(): Promise<WaitingListPerson | null> {
    for (;;) {
      const [next] = await this.waiting(1);
      if (!next) return null;
      const taken = await this.entries
        .where({ userId: next.userId })
        .where((entry) => entry.letInAt.isNull())
        .updateAndCount({ letInAt: new Date() });
      if (taken === 1) return next;
    }
  }

  /** Who was let in and still has to hear it, longest waiting first. Someone who is an Owner by now found out. */
  async letInWithoutEmail(): Promise<WaitingListPerson[]> {
    const rows = await this.withoutOwners()
      .where((entry) => entry.letInAt.isNotNull())
      .where((entry) => entry.emailSentAt.isNull())
      .all();
    return rows.map(toPerson);
  }

  /**
   * Runs `send` for someone who was let in and has no email yet, and records it when it answers true.
   * The row stays locked meanwhile, so that a second run waits, looks again and finds it done: a
   * condition on the update alone would come after both had sent. Holding a transaction open for the
   * time of one email is fine in a command that is run by hand; no request may do this.
   * `forNoKeyUpdate`: see `CompaniesRepository.createWithOwner`.
   */
  async sendOnce(userId: string, send: () => Promise<boolean>): Promise<'sent' | 'failed' | 'not_needed'> {
    return this.prisma.db.transaction(async (tx) => {
      const due = await tx.orm.public.WaitingListEntry.select('userId')
        .where({ userId })
        .where((entry) => entry.letInAt.isNotNull())
        .where((entry) => entry.emailSentAt.isNull())
        .forNoKeyUpdate()
        .first();
      if (!due) return 'not_needed';
      if (!(await send())) return 'failed';
      await tx.orm.public.WaitingListEntry.where({ userId }).updateAndCount({ emailSentAt: new Date() });
      return 'sent';
    });
  }

  private withoutOwners() {
    return this.entries
      .select('userId', 'joinedAt')
      .include('user', (user) => user.select('email'))
      .where((entry) => entry.user.none((user) => user.memberships.some((membership) => membership.role.eq('owner'))))
      .orderBy([(entry) => entry.joinedAt.asc(), (entry) => entry.userId.asc()]);
  }
}

// A refined to-one include is typed nullable; `user_id` is a required foreign key.
function toPerson(row: { userId: string; joinedAt: Date; user: { email: string } | null }): WaitingListPerson {
  return { userId: row.userId, email: row.user!.email, joinedAt: row.joinedAt };
}
