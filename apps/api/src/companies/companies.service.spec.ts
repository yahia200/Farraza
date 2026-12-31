import { BadRequestException, ConflictException, ForbiddenException, Logger } from '@nestjs/common';
import { AuthorizationError, AuthorizationModule, AuthorizationService } from '@nestjs/authorization';
import type { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { companyLogo, createCompanySchema, LOGO_MAX_UPLOAD_BYTES } from '@repo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryWaitingListRepository } from '../testing/in-memory-waiting-list.repository.js';
import { samplePdf } from '../testing/sample-files.js';
import type { StorageService } from '../storage/storage.service.js';
import type { User } from '../users/user.js';
import type { CompaniesRepository } from './companies.repository.js';
import { CompaniesService } from './companies.service.js';
import type { Company, CompanyWithRole, MemberRole, Membership } from './company.js';
import { CompanyPolicy } from './company.policy.js';
import type { WaitingListRepository } from './waiting-list/waiting-list.repository.js';

// The pattern of jobs.service.spec.ts: the real service and the real CompanyPolicy, with only the
// repository and the bucket swapped for in-memory fakes.

type PublicApi<T> = { [K in keyof T]: T[K] };

const PUBLIC_URL = 'https://logos.example.com';
const COMPANY_ID = 'company-1';

interface Row {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  logoUploadedAt: Date | null;
  brandColor: string | null;
}

interface MembershipRow {
  userId: string;
  companyId: string;
  role: MemberRole;
}

/** Maps rows to Companies with the same `companyLogo` the real repository uses. */
class InMemoryCompaniesRepository implements PublicApi<CompaniesRepository> {
  readonly rows: Row[] = [
    { id: COMPANY_ID, name: 'Acme', slug: 'acme', logoUrl: null, logoUploadedAt: null, brandColor: null },
  ];

  readonly memberships: MembershipRow[] = [];
  /** How far each count of the Companies was asked to go. */
  readonly counts: number[] = [];
  private nextId = 2;

  private toCompany({ logoUrl, logoUploadedAt, ...row }: Row): Company {
    return { ...row, ...companyLogo({ publicUrl: PUBLIC_URL, companyId: row.id, logoUrl, logoUploadedAt }) };
  }

  async slugExists(slug: string) {
    return this.rows.some((row) => row.slug === slug);
  }

  async findBySlug(slug: string): Promise<Company | null> {
    const row = this.rows.find((candidate) => candidate.slug === slug);
    return row ? this.toCompany(row) : null;
  }

  /** The UNIQUE slug, and one Company per Owner however many calls arrive together. */
  async createWithOwner({ name, slug, ownerId }: { name: string; slug: string; ownerId: string }) {
    if (this.memberships.some(({ userId, role }) => userId === ownerId && role === 'owner')) return null;
    if (this.rows.some((row) => row.slug === slug)) {
      throw Object.assign(new Error('duplicate slug'), { sqlState: '23505' });
    }
    const row: Row = { id: `company-${this.nextId++}`, name, slug, logoUrl: null, logoUploadedAt: null, brandColor: null };
    this.rows.push(row);
    this.memberships.push({ userId: ownerId, companyId: row.id, role: 'owner' });
    return this.toCompany(row);
  }

  async countUpTo(upTo: number) {
    this.counts.push(upTo);
    return Math.min(this.rows.length, upTo);
  }

  async ownsCompany(userId: string) {
    return this.memberships.some((row) => row.userId === userId && row.role === 'owner');
  }

  async findAllForUser(userId: string): Promise<CompanyWithRole[]> {
    return this.memberships
      .filter((membership) => membership.userId === userId)
      .map(({ companyId, role }) => ({ ...this.toCompany(this.rows.find(({ id }) => id === companyId)!), role }));
  }

  async findMembership(): Promise<null> {
    return null;
  }

  async update(
    id: string,
    changes: Parameters<CompaniesRepository['update']>[1],
  ): Promise<Company | null> {
    const row = this.rows.find((candidate) => candidate.id === id);
    if (!row) return null;
    Object.assign(row, changes);
    return this.toCompany(row);
  }

  async addMember() {
    return true;
  }
}

/** The public bucket. */
class FakeStorage implements Pick<StorageService, 'putPublicObject' | 'deletePublicObject'> {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  putFails = false;
  deleteFails = false;

  async putPublicObject(key: string, bytes: Uint8Array, contentType: string) {
    if (this.putFails) throw new Error('bucket unreachable');
    this.objects.set(key, { bytes, contentType });
  }

  async deletePublicObject(key: string) {
    if (this.deleteFails) throw new Error('bucket unreachable');
    this.objects.delete(key);
  }
}

// The leading bytes of each format, as far as `file-type` needs them.
const pngChunk = (type: string, dataLength: number) =>
  Buffer.concat([Buffer.from([0, 0, 0, dataLength]), Buffer.from(type, 'ascii'), Buffer.alloc(dataLength + 4)]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG = Buffer.concat([PNG_SIGNATURE, pngChunk('IHDR', 13), pngChunk('IDAT', 1)]);
const APNG = Buffer.concat([PNG_SIGNATURE, pngChunk('IHDR', 13), pngChunk('acTL', 8), pngChunk('IDAT', 1)]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(12)]);
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00', 'latin1');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

const user: User = { id: 'user-1', name: 'Salma Adel', email: 'salma@example.com', emailVerified: true };
const unverified: User = { ...user, emailVerified: false };
const fileOf = (buffer: Buffer) => ({ buffer, size: buffer.length });

let repository: InMemoryCompaniesRepository;
let storage: FakeStorage;
let waitingList: InMemoryWaitingListRepository;
let service: CompaniesService;
/** The setting MAX_COMPANIES: undefined is no limit, as in development. */
let maxCompanies: number | undefined;

beforeEach(async () => {
  maxCompanies = undefined;
  repository = new InMemoryCompaniesRepository();
  storage = new FakeStorage();
  waitingList = new InMemoryWaitingListRepository();
  const moduleRef = await Test.createTestingModule({
    imports: [AuthorizationModule.forRoot()],
    providers: [CompanyPolicy],
  }).compile();
  service = new CompaniesService(
    repository as unknown as CompaniesRepository,
    moduleRef.get(AuthorizationService),
    storage as unknown as StorageService,
    { get: (name: string) => (name === 'MAX_COMPANIES' ? maxCompanies : undefined) } as unknown as ConfigService,
    waitingList as unknown as WaitingListRepository,
  );
});

/** The membership as CompanyMemberGuard would read it now. */
async function membershipAs(role: MemberRole): Promise<Membership> {
  return { userId: user.id, role, company: (await repository.findBySlug('acme'))! };
}

const current = async () => service.findBySlug('acme');
const key = `${COMPANY_ID}/logo`;

describe('creating a Company', () => {
  /** Someone else's Company, or one the User made before the Beta. */
  function addCompany(slug: string, role: MemberRole) {
    const id = `existing-${slug}`;
    repository.rows.push({ id, name: slug, slug, logoUrl: null, logoUploadedAt: null, brandColor: null });
    repository.memberships.push({ userId: user.id, companyId: id, role });
  }
  const slugsOf = async () => (await service.listForUser(user.id)).map(({ slug }) => slug);

  it('makes a verified User its Owner', async () => {
    expect(await service.creation(user)).toMatchObject({ refusal: null });

    const company = await service.create(user, { name: 'River Bank' });

    expect(company).toMatchObject({ name: 'River Bank', slug: 'river-bank', role: 'owner' });
    expect(await service.listForUser(user.id)).toEqual([company]);
  });

  it('refuses an unverified email with a 403 and its code', async () => {
    expect(await service.creation(unverified)).toMatchObject({ refusal: 'email_not_verified' });

    const refused = service.create(unverified, { name: 'River Bank' });

    await expect(refused).rejects.toBeInstanceOf(ForbiddenException);
    await expect(refused).rejects.toMatchObject({
      response: { errorCode: 'email_not_verified', message: 'Verify your email first.' },
    });
    expect(await slugsOf()).toEqual([]);
  });

  it('refuses a second Company with a 409 and its code', async () => {
    await service.create(user, { name: 'River Bank' });
    expect(await service.creation(user)).toMatchObject({ refusal: 'already_owner' });

    const refused = service.create(user, { name: 'Another One' });

    await expect(refused).rejects.toBeInstanceOf(ConflictException);
    await expect(refused).rejects.toMatchObject({
      response: { errorCode: 'already_owner', message: 'Each account can own one company during the beta.' },
    });
    expect(await slugsOf()).toEqual(['river-bank']);
  });

  it('tells an unverified Owner about the Company first: verifying would not help', async () => {
    addCompany('old-one', 'owner');

    expect(await service.creation(unverified)).toMatchObject({ refusal: 'already_owner' });
    await expect(service.create(unverified, { name: 'Another One' })).rejects.toMatchObject({
      response: { errorCode: 'already_owner' },
    });
  });

  it('leaves an Owner of several all of them, and adds no other', async () => {
    addCompany('old-one', 'owner');
    addCompany('old-two', 'owner');

    await expect(service.create(user, { name: 'Old Three' })).rejects.toBeInstanceOf(ConflictException);
    expect(await slugsOf()).toEqual(['old-one', 'old-two']);
  });

  it.each(['admin', 'recruiter', 'interviewer'] as const)('lets a Member who is only %s elsewhere create one', async (role) => {
    addCompany('elsewhere', role);

    expect(await service.creation(user)).toMatchObject({ refusal: null });
    await service.create(user, { name: 'River Bank' });

    expect(await slugsOf()).toEqual(['elsewhere', 'river-bank']);
  });

  it('makes one Company of two requests at once, and refuses the other as a second one', async () => {
    const results = await Promise.allSettled([
      service.create(user, { name: 'River Bank' }),
      service.create(user, { name: 'River Bank' }),
    ]);

    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: { response: { errorCode: 'already_owner' } },
    });
    expect(await slugsOf()).toEqual(['river-bank']);
  });

  // Acme exists in every one of these, and it is someone else's.
  describe('when the number of Companies is limited', () => {
    it('refuses with a 409 and its code once that many exist', async () => {
      maxCompanies = 1;
      expect(await service.creation(user)).toMatchObject({ refusal: 'beta_full' });

      const refused = service.create(user, { name: 'River Bank' });

      await expect(refused).rejects.toBeInstanceOf(ConflictException);
      await expect(refused).rejects.toMatchObject({
        response: { errorCode: 'beta_full', message: 'The beta is full.' },
      });
      expect(await slugsOf()).toEqual([]);
    });

    it('lets the last one in, and nobody after', async () => {
      maxCompanies = 2;
      expect(await service.creation(user)).toMatchObject({ refusal: null });

      await service.create(user, { name: 'River Bank' });

      expect(await slugsOf()).toEqual(['river-bank']);
      expect(await service.creation({ ...user, id: 'user-2' })).toMatchObject({ refusal: 'beta_full' });
    });

    it('lets nobody in at 0, also when no Company exists', async () => {
      maxCompanies = 0;
      repository.rows.length = 0;

      expect(await service.creation(user)).toMatchObject({ refusal: 'beta_full' });
    });

    it('has no limit without the setting, and counts nothing', async () => {
      expect(await service.creation(user)).toMatchObject({ refusal: null });
      expect(repository.counts).toEqual([]);
    });

    it('gives the two other reasons first, without counting', async () => {
      maxCompanies = 0;
      expect(await service.creation(unverified)).toMatchObject({ refusal: 'email_not_verified' });
      addCompany('old-one', 'owner');
      expect(await service.creation(user)).toMatchObject({ refusal: 'already_owner' });
      expect(repository.counts).toEqual([]);
    });

    it('keeps a place for someone who was let in from the Waiting list, but only one', async () => {
      maxCompanies = 0;
      await waitingList.join(user.id);
      await waitingList.join('user-2');
      waitingList.rows.get(user.id)!.letInAt = new Date('2026-12-31T10:00:00Z');

      expect(await service.creation(user)).toEqual({ refusal: null, onWaitingList: true });
      await service.create(user, { name: 'River Bank' });

      expect(await slugsOf()).toEqual(['river-bank']);
      await expect(service.create(user, { name: 'Second Bank' })).rejects.toMatchObject({
        response: { errorCode: 'already_owner' },
      });
      // The one behind them still waits.
      expect(await service.creation({ ...user, id: 'user-2' })).toEqual({ refusal: 'beta_full', onWaitingList: true });
    });

    it('counts no further than the limit', async () => {
      maxCompanies = 1;
      addCompany('elsewhere', 'recruiter');

      await service.creation(user);

      expect(repository.counts).toEqual([1]);
    });
  });

  describe('its web address', () => {
    it.each([
      ['Acme Inc.', 'acme-inc'],
      ['HP', 'hp-company'],
      ['خطوتين', 'company'],
      ['Settings Ltd', 'settings-ltd'],
    ])('is made from the name: %s', async (name, slug) => {
      expect(await service.addressFor(name)).toEqual({ slug });
    });

    it.each([
      ['taken', 'Acme', /^acme-[0-9a-f]{4}$/],
      ['reserved for a page of the app', 'Dashboard', /^dashboard-[0-9a-f]{4}$/],
      ['taken and as long as it gets', 'a'.repeat(100), /^a{30}-[0-9a-f]{4}$/],
    ])('gets a random ending when it is %s', async (_why, name, expected) => {
      addCompany('a'.repeat(30), 'recruiter');

      const { slug } = await service.addressFor(name);

      expect(slug).toMatch(expected);
      // What is shown has to pass the check when it comes back.
      expect(createCompanySchema.parse({ name, slug })).toEqual({ name, slug });
    });

    it('is not reserved by asking for it', async () => {
      await service.addressFor('River Bank');

      expect(await service.addressFor('River Bank')).toEqual({ slug: 'river-bank' });
      expect(await slugsOf()).toEqual([]);
    });

    it('is the one the User confirmed, whatever the name would give', async () => {
      const company = await service.create(user, { name: 'River Bank', slug: 'river-bank-9f3c' });

      expect(company).toMatchObject({ name: 'River Bank', slug: 'river-bank-9f3c' });
    });

    it('is refused with a 409 and its code when someone took it meanwhile, and never swapped', async () => {
      const refused = service.create(user, { name: 'Acme', slug: 'acme' });

      await expect(refused).rejects.toBeInstanceOf(ConflictException);
      await expect(refused).rejects.toMatchObject({ response: { errorCode: 'address_taken' } });
      expect(await slugsOf()).toEqual([]);
    });

    it('is not what an Owner hears about, also when it is their own Company that took it', async () => {
      await service.create(user, { name: 'River Bank', slug: 'river-bank' });

      await expect(service.create(user, { name: 'River Bank', slug: 'river-bank' })).rejects.toMatchObject({
        response: { errorCode: 'already_owner' },
      });
    });

    it.each([
      ['Acme', /^acme-[0-9a-f]{4}$/],
      ['Dashboard', /^dashboard-[0-9a-f]{4}$/],
    ])('is picked by the API when none is sent: %s', async (name, expected) => {
      expect((await service.create(user, { name })).slug).toMatch(expected);
    });
  });
});

describe('uploadLogo', () => {
  it.each([
    ['image/png', PNG],
    ['image/jpeg', JPEG],
    ['image/webp', WEBP],
  ])('stores a %s under the company and answers its address', async (contentType, bytes) => {
    const company = await service.uploadLogo(user, await membershipAs('owner'), fileOf(bytes));

    expect(storage.objects.get(key)).toEqual({ bytes, contentType });
    expect(company.logoSource).toBe('upload');
    expect(company.logoUrl).toMatch(new RegExp(`^${PUBLIC_URL}/${key}\\?v=\\d+$`));
    expect(await current()).toEqual(company);
  });

  it('stores a file of exactly the cap', async () => {
    const bytes = Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_UPLOAD_BYTES - PNG.length)]);

    await service.uploadLogo(user, await membershipAs('owner'), fileOf(bytes));

    expect(storage.objects.get(key)?.bytes).toHaveLength(LOGO_MAX_UPLOAD_BYTES);
  });

  it('lets an admin upload', async () => {
    const company = await service.uploadLogo(user, await membershipAs('admin'), fileOf(PNG));

    expect(company.logoSource).toBe('upload');
  });

  it('replaces a pasted link', async () => {
    await service.update(user, await membershipAs('owner'), { logoUrl: 'https://cdn.example/a.png' });

    const company = await service.uploadLogo(user, await membershipAs('owner'), fileOf(PNG));

    expect(company.logoSource).toBe('upload');
    expect(company.logoUrl).toContain(PUBLIC_URL);
  });

  it.each([
    ['a GIF', fileOf(GIF)],
    ['an SVG', fileOf(SVG)],
    ['an animated PNG', fileOf(APNG)],
    ['text', fileOf(Buffer.from('not an image'))],
    ['a PDF', fileOf(samplePdf())],
    ['a PDF with a blank line before its header', fileOf(Buffer.concat([Buffer.from('\n'), samplePdf()]))],
    ['a PNG with a blank line before its header', fileOf(Buffer.concat([Buffer.from('\n'), PNG]))],
    ['an empty file', fileOf(Buffer.alloc(0))],
    ['a file one byte over the cap', fileOf(Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_UPLOAD_BYTES - PNG.length + 1)]))],
    ['no file', undefined],
  ])('refuses %s with a 400 on `logo` and writes nothing', async (_name, file) => {
    await service.update(user, await membershipAs('owner'), { logoUrl: 'https://cdn.example/a.png' });
    const before = await current();

    const refused = service.uploadLogo(user, await membershipAs('owner'), file);

    await expect(refused).rejects.toBeInstanceOf(BadRequestException);
    await expect(refused).rejects.toMatchObject({ response: { errors: [{ path: 'logo' }] } });
    expect(storage.objects.size).toBe(0);
    expect(await current()).toEqual(before);
  });

  it.each(['recruiter', 'interviewer'] as const)('refuses a %s', async (role) => {
    await expect(service.uploadLogo(user, await membershipAs(role), fileOf(PNG))).rejects.toBeInstanceOf(
      AuthorizationError,
    );
    expect(storage.objects.size).toBe(0);
    expect((await current())!.logoUrl).toBeNull();
  });

  it('leaves the company unchanged when the bucket refuses the write', async () => {
    await service.update(user, await membershipAs('owner'), { logoUrl: 'https://cdn.example/a.png' });
    const before = await current();
    storage.putFails = true;

    await expect(service.uploadLogo(user, await membershipAs('owner'), fileOf(PNG))).rejects.toThrow(
      'bucket unreachable',
    );
    expect(await current()).toEqual(before);
  });
});

describe('update, with an uploaded logo', () => {
  beforeEach(async () => {
    await service.uploadLogo(user, await membershipAs('owner'), fileOf(PNG));
  });

  it('keeps the upload when logoUrl is left out', async () => {
    const before = (await current())!;

    const company = await service.update(user, await membershipAs('owner'), { name: 'Acme Ltd' });

    expect(company).toEqual({ ...before, name: 'Acme Ltd' });
    expect(storage.objects.has(key)).toBe(true);
  });

  it('clears the upload and deletes the object when a link is set', async () => {
    const company = await service.update(user, await membershipAs('owner'), {
      logoUrl: 'https://cdn.example/a.png',
    });

    expect(company).toMatchObject({ logoSource: 'link', logoUrl: 'https://cdn.example/a.png' });
    expect(storage.objects.size).toBe(0);
  });

  it('removes the logo and deletes the object for null', async () => {
    const company = await service.update(user, await membershipAs('owner'), { logoUrl: null });

    expect(company).toMatchObject({ logoSource: null, logoUrl: null });
    expect(storage.objects.size).toBe(0);
  });

  it('still saves when the object cannot be deleted, and logs it', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    storage.deleteFails = true;

    const company = await service.update(user, await membershipAs('owner'), { logoUrl: null });

    expect(company).toMatchObject({ logoSource: null, logoUrl: null });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });
});
