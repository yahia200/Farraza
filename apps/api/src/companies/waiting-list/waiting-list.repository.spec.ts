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

describe('WaitingListRepository.letInNext', () => {
  const person = { user_id: 'user-1', joined_at: '2026-12-31 09:00:00+00', user: [{ email: 'salma@example.com' }] };

  it('takes the longest waiting only if nobody else did meanwhile, and goes on to the next', async () => {
    // Another run is faster the first time: the update then finds no row.
    let updates = 0;
    const db = recordingDb((sql) => {
      if (sql.startsWith('SELECT')) return [person];
      return ++updates === 2 ? [person] : [];
    });

    await expect(new WaitingListRepository(db.prisma).letInNext()).resolves.toMatchObject({ userId: 'user-1', email: 'salma@example.com' });

    expect(db.statements).toHaveLength(4);
    const [select, update] = db.statements;
    expect(db.filterOf(select!)).toMatch(/NOT EXISTS .*"role" = 'owner'.*"let_in_at" IS NULL.* ORDER BY "joined_at" ASC, "user_id" ASC LIMIT 1/);
    expect(update).toMatch(/^UPDATE "public"\."waiting_list" SET "let_in_at" = /);
    expect(db.filterOf(update!)).toMatch(/"user_id" = 'user-1'.*"let_in_at" IS NULL/);
  });
});

describe('WaitingListRepository.sendOnce', () => {
  const due = () => recordingDb((sql) => (sql.includes('FOR NO KEY UPDATE') ? [row] : []));

  it('locks the row before the send, and records it in the same transaction', async () => {
    const db = due();
    let sentAfter: string[] = [];

    await expect(
      new WaitingListRepository(db.prisma).sendOnce('user-1', async () => {
        sentAfter = [...db.statements];
        return true;
      }),
    ).resolves.toBe('sent');

    expect(sentAfter).toHaveLength(2);
    expect(sentAfter[0]).toMatch(/^BEGIN/);
    expect(db.filterOf(sentAfter[1]!)).toMatch(/"user_id" = 'user-1'.*"let_in_at" IS NOT NULL.*"email_sent_at" IS NULL.*FOR NO KEY UPDATE/);
    expect(db.statements[2]).toMatch(/^UPDATE "public"\."waiting_list" SET "email_sent_at" = /);
    expect(db.statements[3]).toBe('COMMIT');
  });

  it('records nothing after a failed send, and sends nothing that is not due', async () => {
    const failed = due();
    await expect(new WaitingListRepository(failed.prisma).sendOnce('user-1', async () => false)).resolves.toBe('failed');
    const done = recordingDb();
    let sent = false;
    await expect(new WaitingListRepository(done.prisma).sendOnce('user-1', async () => (sent = true))).resolves.toBe('not_needed');

    expect(sent).toBe(false);
    for (const { statements } of [failed, done]) expect(statements.filter((sql) => sql.startsWith('UPDATE'))).toEqual([]);
  });
});
