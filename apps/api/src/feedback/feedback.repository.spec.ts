import { describe, expect, it } from 'vitest';
import { recordingDb } from '../testing/recording-db.js';
import { FeedbackRepository } from './feedback.repository.js';

describe('FeedbackRepository.create', () => {
  it('adds one row in one statement, and leaves the date to the database', async () => {
    const db = recordingDb(() => [
      {
        id: 'feedback-1',
        user_id: 'user-1',
        message: 'The board is slow',
        page: null,
        created_at: '2026-12-31 09:00:00+00',
      },
    ]);

    await new FeedbackRepository(db.prisma).create({
      userId: 'user-1',
      message: 'The board is slow',
      page: null,
    });

    expect(db.statements).toHaveLength(1);
    const [insert] = db.statements[0]!.split(' RETURNING ');
    expect(insert).toMatch(/^INSERT INTO "public"\."feedback"/);
    expect(insert).not.toContain('"created_at"');
    const { values } = db.sent.find(({ sql }) => sql === db.statements[0])!;
    expect(values).toEqual(expect.arrayContaining(['user-1', 'The board is slow']));
  });
});
