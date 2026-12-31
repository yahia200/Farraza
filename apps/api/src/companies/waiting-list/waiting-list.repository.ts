import { Injectable } from '@nestjs/common';
import type { WaitingListEntry } from '@repo/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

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
}
