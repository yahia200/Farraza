import type { WaitingListPerson, WaitingListRepository } from '../companies/waiting-list/waiting-list.repository.js';

type PublicApi<T> = { [K in keyof T]: T[K] };

interface Row {
  joinedAt: Date;
  letInAt: Date | null;
  emailSentAt: Date | null;
}

/** The `waiting_list` table: a User is its key, so joining again finds the row that is there. */
export class InMemoryWaitingListRepository implements PublicApi<WaitingListRepository> {
  /** By User, whose email address is made from the id: `user-1@example.com`. */
  readonly rows = new Map<string, Row>();
  /** The Users with a row in `memberships` as an Owner. */
  readonly owners = new Set<string>();
  /** The database's clock. */
  now = new Date('2026-12-31T09:00:00Z');
  /** The last send to each User, for the lock on their row. */
  private readonly sends = new Map<string, Promise<unknown>>();

  async join(userId: string) {
    const row = this.rows.get(userId) ?? { joinedAt: this.now, letInAt: null, emailSentAt: null };
    this.rows.set(userId, row);
    return { joinedAt: row.joinedAt };
  }

  async has(userId: string) {
    return this.rows.has(userId);
  }

  async isLetIn(userId: string) {
    return Boolean(this.rows.get(userId)?.letInAt);
  }

  async waiting(limit: number) {
    return this.people(({ letInAt }) => !letInAt).slice(0, limit);
  }

  /** The read and the conditional write are two steps, so another run can come between them. */
  async letInNext() {
    for (;;) {
      const [next] = await this.waiting(1);
      if (!next) return null;
      const row = this.rows.get(next.userId)!;
      if (row.letInAt) continue;
      row.letInAt = this.now;
      return next;
    }
  }

  async letInWithoutEmail() {
    return this.people(({ letInAt, emailSentAt }) => letInAt !== null && !emailSentAt);
  }

  /** A second call for the same User waits for the first and then looks again, as the lock makes it. */
  async sendOnce(userId: string, send: () => Promise<boolean>) {
    const before = this.sends.get(userId) ?? Promise.resolve();
    const mine = before.then(async () => {
      const row = this.rows.get(userId);
      if (!row?.letInAt || row.emailSentAt) return 'not_needed' as const;
      if (!(await send())) return 'failed' as const;
      row.emailSentAt = this.now;
      return 'sent' as const;
    });
    this.sends.set(userId, mine.catch(() => undefined));
    return mine;
  }

  /** Who waited longest first, without the Owners. */
  private people(wanted: (row: Row) => boolean): WaitingListPerson[] {
    return [...this.rows]
      .filter(([userId, row]) => wanted(row) && !this.owners.has(userId))
      .map(([userId, { joinedAt }]) => ({ userId, email: `${userId}@example.com`, joinedAt }))
      .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
  }
}
