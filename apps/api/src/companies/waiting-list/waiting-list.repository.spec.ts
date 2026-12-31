import { describe, expect, it } from 'vitest';
import { recordingDb } from '../../testing/recording-db.js';
import { WaitingListRepository } from './waiting-list.repository.js';

const row = { user_id: 'user-1', joined_at: '2026-12-31 09:00:00+00', let_in_at: null, email_sent_at: null };

describe('WaitingListRepository.join', () => {
  it('settles on one row in one statement, and leaves the dates to the row that is there', async () => {
    const db = recordingDb(() => [row]);

    await expect(new WaitingListRepository(db.prisma).join('user-1')).resolves.toEqual({
      joinedAt: new Date('2026-12-31T09:00:00Z'),
    });

    expect(db.statements).toHaveLength(1);
    const [insert, onConflict] = db.statements[0]!.split(' ON CONFLICT ');
    expect(insert).toMatch(/^INSERT INTO "public"\."waiting_list"/);
    expect(onConflict).toMatch(/^\("user_id"\) DO UPDATE SET /);
    // Only what is returned may name a date: neither the insert nor the update sets one.
    const [update] = onConflict!.split(' RETURNING ');
    expect(insert! + update!).not.toMatch(/joined_at"|let_in_at"|email_sent_at"/);
  });
});

describe('WaitingListRepository.has', () => {
  it.each([
    [[row], true],
    [[], false],
  ])('looks the User up by the key', async (rows, expected) => {
    const db = recordingDb(() => rows);

    await expect(new WaitingListRepository(db.prisma).has('user-1')).resolves.toBe(expected);

    expect(db.statements).toHaveLength(1);
    expect(db.filterOf(db.statements[0]!)).toMatch(/^"user_id" = 'user-1'/);
  });
});
