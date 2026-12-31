import type { WaitingListRepository } from '../companies/waiting-list/waiting-list.repository.js';

type PublicApi<T> = { [K in keyof T]: T[K] };

/** The `waiting_list` table: a User is its key, so joining again finds the row that is there. */
export class InMemoryWaitingListRepository implements PublicApi<WaitingListRepository> {
  /** When each User joined. */
  readonly rows = new Map<string, Date>();
  /** The database's clock. */
  now = new Date('2026-12-31T09:00:00Z');

  async join(userId: string) {
    const joinedAt = this.rows.get(userId) ?? this.now;
    this.rows.set(userId, joinedAt);
    return { joinedAt };
  }

  async has(userId: string) {
    return this.rows.has(userId);
  }
}
