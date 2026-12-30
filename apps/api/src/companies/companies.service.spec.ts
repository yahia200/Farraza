import { BadRequestException, Logger } from '@nestjs/common';
import { AuthorizationError, AuthorizationModule, AuthorizationService } from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import { companyLogo, LOGO_MAX_UPLOAD_BYTES } from '@repo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePdf } from '../testing/sample-files.js';
import type { StorageService } from '../storage/storage.service.js';
import type { User } from '../users/user.js';
import type { CompaniesRepository } from './companies.repository.js';
import { CompaniesService } from './companies.service.js';
import type { Company, CompanyWithRole, MemberRole, Membership } from './company.js';
import { CompanyPolicy } from './company.policy.js';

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

/** Maps rows to Companies with the same `companyLogo` the real repository uses. */
class InMemoryCompaniesRepository implements PublicApi<CompaniesRepository> {
  readonly rows: Row[] = [
    { id: COMPANY_ID, name: 'Acme', slug: 'acme', logoUrl: null, logoUploadedAt: null, brandColor: null },
  ];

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

  async createWithOwner({ name, slug }: Parameters<CompaniesRepository['createWithOwner']>[0]): Promise<Company> {
    if (await this.slugExists(slug)) {
      // What Postgres answers for the UNIQUE slug.
      throw Object.assign(new Error('duplicate key'), { sqlState: '23505' });
    }
    const row = { id: `company-${this.rows.length + 1}`, name, slug, logoUrl: null, logoUploadedAt: null, brandColor: null };
    this.rows.push(row);
    return this.toCompany(row);
  }

  async findAllForUser(): Promise<CompanyWithRole[]> {
    return [];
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

const user: User = { id: 'user-1' } as User;
const fileOf = (buffer: Buffer) => ({ buffer, size: buffer.length });

let repository: InMemoryCompaniesRepository;
let storage: FakeStorage;
let service: CompaniesService;

beforeEach(async () => {
  repository = new InMemoryCompaniesRepository();
  storage = new FakeStorage();
  const moduleRef = await Test.createTestingModule({
    imports: [AuthorizationModule.forRoot()],
    providers: [CompanyPolicy],
  }).compile();
  service = new CompaniesService(
    repository as unknown as CompaniesRepository,
    moduleRef.get(AuthorizationService),
    storage as unknown as StorageService,
  );
});

/** The membership as CompanyMemberGuard would read it now. */
async function membershipAs(role: MemberRole): Promise<Membership> {
  return { userId: user.id, role, company: (await repository.findBySlug('acme'))! };
}

const current = async () => service.findBySlug('acme');
const key = `${COMPANY_ID}/logo`;

describe('create', () => {
  it("gives a company the address of its name, unless that address is the web app's own page", async () => {
    expect((await service.create(user.id, { name: 'Private Parks' })).slug).toBe('private-parks');
    expect((await service.create(user.id, { name: 'Privacy' })).slug).toMatch(/^privacy-[0-9a-f]{4}$/);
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
