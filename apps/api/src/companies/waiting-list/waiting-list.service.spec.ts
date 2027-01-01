import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { AuthorizationService } from '@nestjs/authorization';
import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it } from 'vitest';
import type { StorageService } from '../../storage/storage.service.js';
import { InMemoryWaitingListRepository } from '../../testing/in-memory-waiting-list.repository.js';
import type { User } from '../../users/user.js';
import type { CompaniesRepository } from '../companies.repository.js';
import { CompaniesService } from '../companies.service.js';
import type { WaitingListRepository } from './waiting-list.repository.js';
import { WaitingListService } from './waiting-list.service.js';

// The real CompaniesService decides whether the Beta is full, on a fake of the two reads it needs.

const user: User = { id: 'user-1', name: 'Salma Adel', email: 'salma@example.com', emailVerified: true };
const unverified: User = { ...user, emailVerified: false };

let companiesThatExist: number;
let maxCompanies: number | undefined;
let owners: Set<string>;
let repository: InMemoryWaitingListRepository;
let companies: CompaniesService;
let service: WaitingListService;

beforeEach(() => {
  companiesThatExist = 20;
  maxCompanies = 20;
  owners = new Set();
  repository = new InMemoryWaitingListRepository();
  const reads: Pick<CompaniesRepository, 'ownsCompany' | 'countUpTo'> = {
    ownsCompany: async (userId) => owners.has(userId),
    countUpTo: async (upTo) => Math.min(companiesThatExist, upTo),
  };
  companies = new CompaniesService(
    reads as CompaniesRepository,
    {} as AuthorizationService,
    {} as StorageService,
    { get: () => maxCompanies } as unknown as ConfigService,
    repository as unknown as WaitingListRepository,
  );
  service = new WaitingListService(companies, repository as unknown as WaitingListRepository);
});

const onWaitingList = async (who = user) => (await companies.creation(who)).onWaitingList;

describe('joining the Waiting list', () => {
  it('puts a verified User on it while the Beta is full', async () => {
    expect(await companies.creation(user)).toEqual({ refusal: 'beta_full', onWaitingList: false });

    expect(await service.join(user)).toEqual({ joinedAt: new Date('2026-12-31T09:00:00Z') });

    expect(await companies.creation(user)).toEqual({ refusal: 'beta_full', onWaitingList: true });
    expect(await onWaitingList({ ...user, id: 'user-2' })).toBe(false);
  });

  it('answers a second time as the first, and keeps the first date', async () => {
    const first = await service.join(user);
    repository.now = new Date('2027-01-15T09:00:00Z');

    expect(await service.join(user)).toEqual(first);
    expect(first.joinedAt).toEqual(new Date('2026-12-31T09:00:00Z'));
  });

  it('refuses an unverified email with a 403 and its code', async () => {
    const refused = service.join(unverified);

    await expect(refused).rejects.toBeInstanceOf(ForbiddenException);
    await expect(refused).rejects.toMatchObject({ response: { errorCode: 'email_not_verified' } });
    expect(await onWaitingList()).toBe(false);
  });

  it('refuses an Owner with a 409 and its code', async () => {
    owners.add(user.id);

    const refused = service.join(user);

    await expect(refused).rejects.toBeInstanceOf(ConflictException);
    await expect(refused).rejects.toMatchObject({ response: { errorCode: 'already_owner' } });
    expect(await onWaitingList()).toBe(false);
  });

  it.each([
    ['has one place left', () => { companiesThatExist = 19; }],
    ['has no limit', () => { maxCompanies = undefined; }],
  ])('is refused with a 409 and a code of its own while the Beta %s', async (_when, given) => {
    given();

    const refused = service.join(user);

    await expect(refused).rejects.toBeInstanceOf(ConflictException);
    await expect(refused).rejects.toMatchObject({
      response: { errorCode: 'beta_has_places', message: 'The beta still has places. You can create your company now.' },
    });
    expect(await onWaitingList()).toBe(false);
  });
});
