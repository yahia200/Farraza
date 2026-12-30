import { describe, expect, it } from 'vitest';
import { recordingDb } from '../../testing/recording-db.js';
import { MembershipsRepository } from './memberships.repository.js';

describe('MembershipsRepository reads', () => {
  it('lists members reading only the name and email of each user', async () => {
    const db = recordingDb();

    await new MembershipsRepository(db.prisma).listForCompany('company-1');

    expect(db.columnsRead('users')).toEqual(['email', 'name']);
  });

  it('lists nothing for a company with no members', async () => {
    const db = recordingDb();

    await expect(
      new MembershipsRepository(db.prisma).listForCompany('company-1'),
    ).resolves.toEqual([]);
  });

  it('finds one member reading only the name and email of the user', async () => {
    const db = recordingDb();

    await new MembershipsRepository(db.prisma).findMember(
      'company-1',
      'user-1',
    );

    expect(db.columnsRead('users')).toEqual(['email', 'name']);
  });

  it('answers null for a user who is not a member', async () => {
    const db = recordingDb();

    await expect(
      new MembershipsRepository(db.prisma).findMember('company-1', 'user-1'),
    ).resolves.toBeNull();
  });
});
