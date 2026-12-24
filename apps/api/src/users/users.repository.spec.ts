import { describe, expect, it } from 'vitest';
import { recordingDb } from '../testing/recording-db.js';
import { UsersRepository } from './users.repository.js';

const userRow = {
  id: 'user-1',
  email: 'ada@example.com',
  email_verified: true,
  name: 'Ada',
};
const user = {
  id: 'user-1',
  email: 'ada@example.com',
  emailVerified: true,
  name: 'Ada',
};

const answer = (sql: string) =>
  sql.includes('FROM "public"."users"') ? [userRow] : [];

describe('UsersRepository lookups', () => {
  // The session lookup behind every signed-in request, candidate detail and member lists included.
  it('finds a user by id without reading the password hash', async () => {
    const db = recordingDb(answer);

    await expect(
      new UsersRepository(db.prisma).findById('user-1'),
    ).resolves.toEqual(user);

    expect(db.columnsRead('users')).toEqual([
      'email',
      'email_verified',
      'id',
      'name',
    ]);
  });

  // How a member is added.
  it('finds a user by email without reading the password hash', async () => {
    const db = recordingDb(answer);

    await expect(
      new UsersRepository(db.prisma).findByEmail(' Ada@Example.com '),
    ).resolves.toEqual(user);

    expect(db.columnsRead('users')).toEqual([
      'email',
      'email_verified',
      'id',
      'name',
    ]);
  });

  it('answers null when there is no such user', async () => {
    const users = new UsersRepository(recordingDb().prisma);

    await expect(users.findById('user-1')).resolves.toBeNull();
    await expect(users.findByEmail('nobody@example.com')).resolves.toBeNull();
  });
});
