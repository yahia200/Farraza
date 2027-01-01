import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CHUNKER_VERSION,
  CV_DOCX_TYPE,
  CV_EXTRACTOR_VERSION,
  CV_PDF_TYPE,
  CV_TEXT_CAP,
  JOB_FULL_CODE,
  JOB_FULL_MESSAGE,
  extractContactSuggestions,
  type CvMode,
  type FormFields,
  type Requirement,
  type ScreeningRule,
} from '@repo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SNIFF_BYTES } from '../storage/file-sniff.js';
import type {
  PresignedUpload,
  UploadDeclaration,
  UploadTarget,
} from '../storage/storage.js';
import type { StorageService } from '../storage/storage.service.js';
import {
  sampleDocx,
  sampleDocxCutInContentTypes,
  sampleJpeg,
  sampleLinuxExecutable,
  sampleM4a,
  sampleM4aWithMp4Brand,
  sampleMov,
  sampleMp3,
  sampleMp4,
  sampleOgg,
  samplePdf,
  samplePng,
  sampleSvg,
  sampleWav,
  sampleWebm,
  sampleWebp,
  sampleWindowsExecutable,
  sampleZip,
} from '../testing/sample-files.js';
import type {
  CompanyOpenJobs,
  FileToVerify,
  NewApplication,
  NewCvText,
  NewMatchScore,
  NewPendingFile,
  NewRequirementResult,
  OpenJob,
  SubmitResult,
} from './application.js';
import {
  EmbedderError,
  type EmbedKind,
  type EmbedOptions,
  type Embedder,
  type EmbedResult,
} from '../embedding/embedder.js';
import type { MatchScoreInput, RequirementVector } from '../embedding-match/embedding-match.js';
import type { EmbeddingMatchRepository } from '../embedding-match/embedding-match.repository.js';
import { EmbeddingMatchService } from '../embedding-match/embedding-match.service.js';
import type { ApplicationsRepository } from './applications.repository.js';
import { ApplicationsService } from './applications.service.js';
import type { SubmitApplicationDto } from './dto/submit-application.dto.js';

// Same pattern as jobs.service.spec.ts: the real service, hand-written in-memory fakes for the
// repository and the storage service, assertions through the service's public methods. The fake
// repository mirrors the SQL rules that matter here (one application per email and job; a file
// attaches only if it is this job's, this purpose, unattached and pending), so these tests pin the
// service's behaviour, not the SQL. Those rules are checked against the real database by hand.

type PublicApi<T> = { [K in keyof T]: T[K] };

interface StoredFile extends NewPendingFile {
  applicationId: string | null;
  status: 'pending' | 'uploaded';
  uploadedAt: Date | null;
}

/** A row of `application_match_scores`: as the submit writes it, or as scoring replaces it. */
type StoredMatchScore = (NewMatchScore | MatchScoreInput) & { applicationId: string };

class InMemoryApplicationsRepository implements PublicApi<ApplicationsRepository> {
  private readonly jobs: OpenJob[] = [];
  private readonly files = new Map<string, StoredFile>();
  private readonly applied = new Set<string>();
  private nextApplicationId = 1;
  /** By job id, how many Applications it held before the test. */
  private readonly seeded = new Map<string, number>();
  private counts = 0;
  /** Test setup: which count fails, as when the database drops the connection. The first is 1. */
  countFailsAt: number | null = null;
  readonly applications: NewApplication[] = [];
  /** The `cv_texts` table: one row per CV file, written with the Application. */
  readonly cvTexts: NewCvText[] = [];
  /** The `application_requirement_results` table: at most one row per Application, written with it. */
  readonly requirementResults: NewRequirementResult[] = [];
  /** The `application_match_scores` table: at most one row per Application, written with it. */
  readonly matchScores: Array<StoredMatchScore> = [];
  /** Every company a job was seeded for, with its public branding — so the listing knows it exists. */
  private readonly companies = new Map<string, OpenJob['company']>();
  /** One row per seeded job (open or not), for the public listing: like the `jobs` table's rows. */
  private readonly jobRows: Array<{
    companySlug: string;
    open: boolean;
    title: string;
    slug: string;
    description: string | null;
  }> = [];
  /** Test setup: a file whose attach loses a race (another submit takes it between the check and the attach). */
  raceOnFile: string | null = null;

  /** Test setup: an open job. Pass `open: false` for a closed one (applicants can't see it). */
  seedJob(options: {
    slug: string;
    cvMode: CvMode;
    open?: boolean;
    fields?: FormFields;
    screeningRules?: ScreeningRule[];
    /** The job's current Requirements version; omit for a job that never had any. */
    requirements?: { version: number; list: Requirement[] };
    logoUrl?: string | null;
    brandColor?: string | null;
    lastApplicationAt?: Date;
  }): OpenJob {
    const job: OpenJob = {
      company: {
        id: 'company-1',
        name: 'Acme',
        slug: 'acme',
        logoUrl: options.logoUrl ?? null,
        brandColor: options.brandColor ?? null,
      },
      job: {
        id: `job-${options.slug}`,
        title: options.slug,
        description: null,
      },
      form: {
        id: `form-${options.slug}`,
        fields: options.fields ?? [],
        cvMode: options.cvMode,
      },
      screeningRules: options.screeningRules ?? [],
      requirements: options.requirements ?? null,
      firstStageId: 'stage-applied',
      rejectedStageId: 'stage-rejected',
      lastApplicationAt: options.lastApplicationAt ?? null,
    };
    this.companies.set(job.company.slug, job.company);
    this.jobRows.push({
      companySlug: job.company.slug,
      open: options.open !== false,
      title: job.job.title,
      slug: options.slug,
      description: job.job.description,
    });
    if (options.open !== false) this.jobs.push(job);
    return job;
  }

  /** Test setup: a job that already holds this many Applications. */
  seedApplications(job: OpenJob, count: number): void {
    this.seeded.set(job.job.id, count);
  }

  /** Every Application counts, whatever its status; never more than `upTo` (as the real query). */
  async countApplicationsUpTo(_companyId: string, jobId: string, upTo: number): Promise<number> {
    if (++this.counts === this.countFailsAt) throw new Error('connection lost');
    const sent = this.applications.filter((application) => application.jobId === jobId).length;
    return Math.min((this.seeded.get(jobId) ?? 0) + sent, upTo);
  }

  /** The company's branding and open jobs, or null when no company has that slug (mirrors the SQL). */
  async listCompanyOpenJobs(companySlug: string): Promise<CompanyOpenJobs | null> {
    const company = this.companies.get(companySlug);
    if (!company) return null;
    return {
      company: {
        name: company.name,
        slug: company.slug,
        logoUrl: company.logoUrl,
        brandColor: company.brandColor,
      },
      jobs: this.jobRows
        .filter((row) => row.companySlug === companySlug && row.open)
        .map((row) => ({ title: row.title, slug: row.slug, description: row.description })),
    };
  }

  /** The company's branding only, or null when no company has that slug. */
  async findCompanyBranding(companySlug: string): Promise<CompanyOpenJobs['company'] | null> {
    const company = this.companies.get(companySlug);
    if (!company) return null;
    return {
      name: company.name,
      slug: company.slug,
      logoUrl: company.logoUrl,
      brandColor: company.brandColor,
    };
  }

  /** The Job's current Requirements version, or null when it never had any. */
  requirementsOf(jobId: string): OpenJob['requirements'] {
    return this.jobs.find((found) => found.job.id === jobId)?.requirements ?? null;
  }

  /** Test setup: a file that was uploaded for a job but not yet submitted. */
  seedPendingFile(
    jobId: string,
    id: string,
    options: { fieldKey?: string } = {},
  ): void {
    this.files.set(id, {
      id,
      companyId: 'company-1',
      jobId,
      purpose: options.fieldKey ? 'answer' : 'cv',
      fieldKey: options.fieldKey ?? null,
      storageKey: `companies/company-1/jobs/${jobId}/files/${id}`,
      originalName: 'cv.pdf',
      mimeType: CV_PDF_TYPE,
      sizeBytes: 1000,
      applicationId: null,
      status: 'pending',
      uploadedAt: null,
    });
  }

  file(id: string): StoredFile | undefined {
    const file = this.files.get(id);
    return file && { ...file };
  }

  /** The SQL's rule for a file that can still be checked, attached or removed: this job's, pending, unattached. */
  private isOpenFile(file: StoredFile, companyId: string, jobId: string) {
    return (
      file.companyId === companyId &&
      file.jobId === jobId &&
      file.status === 'pending' &&
      file.applicationId === null
    );
  }

  async findFilesToVerify(
    companyId: string,
    jobId: string,
    ids: string[],
  ): Promise<FileToVerify[]> {
    return ids.flatMap((id) => {
      const file = this.files.get(id);
      if (!file || !this.isOpenFile(file, companyId, jobId)) return [];
      return [
        {
          id: file.id,
          purpose: file.purpose,
          fieldKey: file.fieldKey ?? null,
          storageKey: file.storageKey,
          sizeBytes: file.sizeBytes,
        },
      ];
    });
  }

  async deletePendingFile(
    companyId: string,
    jobId: string,
    id: string,
  ): Promise<void> {
    const file = this.files.get(id);
    if (file && this.isOpenFile(file, companyId, jobId)) this.files.delete(id);
  }

  async findOpenJob(
    companySlug: string,
    jobSlug: string,
  ): Promise<OpenJob | null> {
    return (
      this.jobs.find(
        (j) => j.company.slug === companySlug && j.job.title === jobSlug,
      ) ?? null
    );
  }

  async createPendingFile(input: NewPendingFile): Promise<void> {
    this.files.set(input.id, {
      ...input,
      applicationId: null,
      status: 'pending',
      uploadedAt: null,
    });
  }

  async submit(input: NewApplication): Promise<SubmitResult> {
    const person = `${input.jobId}:${input.candidate.email}`;
    if (this.applied.has(person)) return 'duplicate';

    // All or nothing, like the transaction: check every file before changing anything.
    const toAttach = input.files.map((wanted) => ({
      wanted,
      file: this.files.get(wanted.id),
    }));
    for (const { wanted, file } of toAttach) {
      const attachable =
        file &&
        file.companyId === input.companyId &&
        file.jobId === input.jobId &&
        file.purpose === wanted.purpose &&
        (file.fieldKey ?? null) === wanted.fieldKey &&
        file.status === 'pending' &&
        file.applicationId === null &&
        wanted.id !== this.raceOnFile;
      if (!attachable) return { status: 'file_conflict', fileId: wanted.id };
    }

    const applicationId = `application-${this.nextApplicationId++}`;
    for (const { wanted, file } of toAttach) {
      Object.assign(file!, {
        applicationId,
        status: 'uploaded',
        uploadedAt: new Date(),
        mimeType: wanted.mimeType,
      });
    }
    this.applied.add(person);
    this.applications.push(input);
    // Same transaction as the Application: only reached when nothing above refused the submit.
    if (input.cvText) this.cvTexts.push(input.cvText);
    if (input.requirementResult) this.requirementResults.push(input.requirementResult);
    if (input.matchScore) this.matchScores.push({ ...input.matchScore, applicationId });
    return { status: 'created', applicationId };
  }
}

/**
 * The scoring service's side of the same database: it reads the CV text and the Requirements the
 * submit saved, and replaces the score row the submit wrote. An Application that was not committed
 * has no row here, so scoring it would find nothing.
 */
class InMemoryEmbeddingMatchRepository implements PublicApi<EmbeddingMatchRepository> {
  /** Test setup: these calls fail, as they do when the database drops the connection. */
  readonly failing = new Set<keyof EmbeddingMatchRepository>();
  /** Test setup: how long reading the CV text takes. */
  cvTextTakesMs = 0;
  private readonly requirementVectors: RequirementVector[] = [];

  constructor(private readonly saved: InMemoryApplicationsRepository) {}

  private answer(call: keyof EmbeddingMatchRepository): void {
    if (this.failing.has(call)) throw new Error('the database dropped the connection');
  }

  private indexOf(applicationId: string): number {
    return this.saved.matchScores.findIndex((row) => row.applicationId === applicationId);
  }

  async findCvText(_companyId: string, jobId: string, applicationId: string) {
    if (this.cvTextTakesMs > 0) await answerAfter(this.cvTextTakesMs);
    this.answer('findCvText');
    const cv = this.saved.cvTexts.find((row) => this.saved.file(row.fileId)?.applicationId === applicationId);
    if (!cv || this.saved.file(cv.fileId)?.jobId !== jobId) return null;
    return { status: cv.status, text: cv.text };
  }

  async findCurrentRequirements(_companyId: string, jobId: string) {
    this.answer('findCurrentRequirements');
    const current = this.saved.requirementsOf(jobId);
    return current && { version: current.version, requirements: current.list };
  }

  async findRequirementVectors() {
    this.answer('findRequirementVectors');
    return [...this.requirementVectors];
  }

  async saveRequirementVectors(_companyId: string, _jobId: string, _version: number, rows: RequirementVector[]) {
    this.answer('saveRequirementVectors');
    this.requirementVectors.push(...rows);
  }

  /** No Requirements are saved during these submits, so a version is never outdated. */
  async deleteOutdatedRequirementVectors() {
    this.answer('deleteOutdatedRequirementVectors');
  }

  async saveScore(input: MatchScoreInput) {
    this.answer('saveScore');
    const index = this.indexOf(input.applicationId);
    if (index === -1) this.saved.matchScores.push(input);
    else this.saved.matchScores[index] = input;
  }

  async deletePendingScore(_companyId: string, _jobId: string, applicationId: string) {
    this.answer('deletePendingScore');
    const index = this.indexOf(applicationId);
    if (this.saved.matchScores[index]?.status !== 'pending') return 0;
    this.saved.matchScores.splice(index, 1);
    return 1;
  }

  async failPendingScore(companyId: string, jobId: string, applicationId: string) {
    this.answer('failPendingScore');
    const index = this.indexOf(applicationId);
    const row = this.saved.matchScores[index];
    if (row?.status !== 'pending') return 0;
    const { requirementsVersion } = row;
    this.saved.matchScores[index] = {
      status: 'not_scored',
      reason: 'embedder_failed',
      model: null,
      companyId,
      jobId,
      applicationId,
      requirementsVersion,
    };
    return 1;
  }
}

/** Gives every text the same vector, so a CV always scores 1. Can fail, be paused or be slow. */
class FakeEmbedder implements Embedder {
  readonly model = 'fake-model';
  pausedUntil: Date | null = null;
  down = false;
  /** How long each call takes; a call is cut off when its signal fires, as the real ones are. */
  takesMs = 0;
  readonly calls: EmbedKind[] = [];

  async embed(texts: string[], kind: EmbedKind, { signal }: EmbedOptions = {}): Promise<EmbedResult> {
    this.calls.push(kind);
    if (this.pausedUntil) throw new EmbedderError('the daily limit is used up');
    if (this.down) throw new EmbedderError('connection refused');
    if (signal?.aborted) throw new EmbedderError('no time left');
    if (this.takesMs > 0) {
      await answerAfter(this.takesMs, signal).catch(() => {
        throw new EmbedderError('gave up waiting');
      });
    }
    return { vectors: texts.map(() => [1, 0, 0]), model: this.model, dimensions: 3 };
  }
}

/** Resolves after `ms`, or rejects as soon as `limit` fires. */
function answerAfter(ms: number, limit?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const cutOff = () => {
      clearTimeout(timer);
      reject(new Error('the read was cut off'));
    };
    if (limit?.aborted) cutOff();
    limit?.addEventListener('abort', cutOff);
  });
}

class FakeStorage
  implements
    Pick<
      PublicApi<StorageService>,
      'createUpload' | 'readLeadingBytes' | 'deleteObject'
    >
{
  readonly requests: Array<{
    target: UploadTarget;
    declared: UploadDeclaration;
  }> = [];
  /** The bucket's contents: what the browser's PUT leaves behind. */
  private readonly objects = new Map<string, Uint8Array>();
  readonly reads: Array<{ key: string; length: number }> = [];
  readonly deleted: string[] = [];
  /** Test setup: make deleting fail, as an unreachable bucket would. */
  failDeletes = false;
  /** Test setup: reading this key fails, as it does when the bucket does not answer in time. */
  failReadsOf: string | null = null;
  /** Test setup: the first bytes arrive, but a read of a whole file fails. */
  failWholeReads = false;
  /** How many whole files were being read at the same moment, at most. */
  mostWholeReadsAtOnce = 0;
  private wholeReadsNow = 0;

  /** Test setup: the browser has PUT these bytes. */
  put(key: string, bytes: Uint8Array): void {
    this.objects.set(key, bytes);
  }

  has(key: string): boolean {
    return this.objects.has(key);
  }

  /**
   * Test setup: hold every read back until this many are waiting, so a test only finishes when
   * that many files are checked at once. Released last first, so the answers arrive out of order.
   */
  holdReadsUntil = 1;
  private waiting: Array<() => void> = [];

  /** Test setup: how long the bucket takes to answer a read of the first bytes, and of a whole file. */
  firstLookTakesMs = 0;
  wholeReadTakesMs = 0;

  /**
   * Like a ranged GET: the first `length` bytes and the whole object's size, or null if absent.
   * Cut off when `limit` fires, as the real client is.
   */
  async readLeadingBytes(key: string, length: number, limit?: AbortSignal) {
    this.reads.push({ key, length });
    const takesMs = length > SNIFF_BYTES ? this.wholeReadTakesMs : this.firstLookTakesMs;
    if (takesMs > 0) await answerAfter(takesMs, limit);
    await new Promise<void>((resolve) => {
      this.waiting.push(resolve);
      if (this.waiting.length < this.holdReadsUntil) return;
      this.waiting.reverse().forEach((release) => release());
      this.waiting = [];
    });
    if (key === this.failReadsOf) throw new Error('bucket did not answer in time');
    if (length > SNIFF_BYTES) {
      this.wholeReadsNow += 1;
      this.mostWholeReadsAtOnce = Math.max(this.mostWholeReadsAtOnce, this.wholeReadsNow);
      // Long enough for a second read to start, if anything would start one.
      await new Promise((resolve) => setTimeout(resolve, 10));
      this.wholeReadsNow -= 1;
      if (this.failWholeReads) throw new Error('bucket stopped halfway');
    }
    const object = this.objects.get(key);
    return object ? { bytes: object.subarray(0, length), sizeBytes: object.length } : null;
  }

  async deleteObject(key: string) {
    if (this.failDeletes) throw new Error('bucket unreachable');
    this.deleted.push(key);
    this.objects.delete(key);
  }

  async createUpload(
    target: UploadTarget,
    declared: UploadDeclaration,
  ): Promise<PresignedUpload> {
    this.requests.push({ target, declared });
    const key = `companies/${target.companyId}/jobs/${target.jobId}/files/${target.fileId}`;
    return { key, url: `https://bucket.test/${key}?signed` };
  }
}

const applicant = (
  overrides: Partial<SubmitApplicationDto> = {},
): SubmitApplicationDto => ({
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: '+201001234567',
  answers: {},
  ...overrides,
});

const pdf = {
  purpose: 'cv',
  originalName: 'cv.pdf',
  contentType: CV_PDF_TYPE,
  sizeBytes: 2048,
} as const;

const MB = 1024 * 1024;

describe('ApplicationsService', () => {
  let repository: InMemoryApplicationsRepository;
  let storage: FakeStorage;
  let scores: InMemoryEmbeddingMatchRepository;
  let embedder: FakeEmbedder;
  let service: ApplicationsService;

  beforeEach(() => {
    repository = new InMemoryApplicationsRepository();
    storage = new FakeStorage();
    scores = new InMemoryEmbeddingMatchRepository(repository);
    embedder = new FakeEmbedder();
    service = serviceWith(embedder);
  });

  /** The service over the fakes; null for the embedder is Layer 3 off. */
  function serviceWith(configured: Embedder | null): ApplicationsService {
    // `new` rather than a Nest provider: Vitest doesn't emit decorator metadata (see jobs.service.spec.ts).
    return new ApplicationsService(
      repository as unknown as ApplicationsRepository,
      storage as unknown as StorageService,
      new EmbeddingMatchService(scores as unknown as EmbeddingMatchRepository, configured),
    );
  }

  /**
   * What the apply page does: ask for an upload declaring a size, then PUT bytes. The bucket would
   * refuse bytes of another length (the URL signs it), but a truncated or swapped object is exactly
   * what the submit-time check exists for, so `declaredSize` may differ from the bytes.
   */
  async function uploadCv(
    bytes: Uint8Array,
    options: { declaredSize?: number; contentType?: string } = {},
  ): Promise<string> {
    const { fileId } = await service.createUpload('acme', 'backend', {
      ...pdf,
      contentType: options.contentType ?? CV_PDF_TYPE,
      sizeBytes: options.declaredSize ?? bytes.length,
    });
    storage.put(repository.file(fileId)!.storageKey, bytes);
    return fileId;
  }

  describe('createUpload', () => {
    it('hands the browser a file id and a URL for exactly the file it declared', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      const upload = await service.createUpload('acme', 'backend', pdf);

      expect(upload.fileId).toMatch(/^[0-9a-f-]{36}$/);
      expect(upload.url).toContain(upload.fileId);
      expect(upload.contentType).toBe(CV_PDF_TYPE);
      expect(storage.requests).toEqual([
        {
          target: {
            companyId: 'company-1',
            jobId: 'job-backend',
            fileId: upload.fileId,
          },
          declared: { contentType: CV_PDF_TYPE, sizeBytes: 2048 },
        },
      ]);
    });

    it('records the file as pending, with the name the applicant gave it and no key from it', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'required' });

      const { fileId } = await service.createUpload('acme', 'backend', {
        ...pdf,
        originalName: '../../my cv (final).pdf',
      });

      expect(repository.file(fileId)).toMatchObject({
        companyId: 'company-1',
        jobId: 'job-backend',
        purpose: 'cv',
        originalName: '../../my cv (final).pdf',
        mimeType: CV_PDF_TYPE,
        sizeBytes: 2048,
        status: 'pending',
        applicationId: null,
        storageKey: `companies/company-1/jobs/job-backend/files/${fileId}`,
      });
    });

    it('accepts a DOCX and a file of exactly 5 MB', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await expect(
        service.createUpload('acme', 'backend', {
          ...pdf,
          originalName: 'cv.docx',
          contentType: CV_DOCX_TYPE,
          sizeBytes: 5 * MB,
        }),
      ).resolves.toBeDefined();
    });

    it('refuses an unknown job', async () => {
      await expect(
        service.createUpload('acme', 'nope', pdf),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a closed job', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional', open: false });

      await expect(
        service.createUpload('acme', 'backend', pdf),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(storage.requests).toEqual([]);
    });

    it('refuses a CV when the form does not ask for one', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'off' });

      await expect(
        service.createUpload('acme', 'backend', pdf),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.requests).toEqual([]);
    });

    it('refuses a file over 5 MB, saying which property is wrong', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      const error = await service
        .createUpload('acme', 'backend', { ...pdf, sizeBytes: 5 * MB + 1 })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        errors: [
          { path: 'sizeBytes', message: 'Your CV must be 5 MB or smaller.' },
        ],
      });
      expect(storage.requests).toEqual([]);
    });

    it.each(['image/png', 'text/html', 'application/msword', ''])(
      'refuses the declared type %j',
      async (contentType) => {
        repository.seedJob({ slug: 'backend', cvMode: 'optional' });

        const error = await service
          .createUpload('acme', 'backend', { ...pdf, contentType })
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).getResponse()).toMatchObject({
          errors: [{ path: 'contentType' }],
        });
        expect(storage.requests).toEqual([]);
      },
    );
  });

  describe('submit', () => {
    it('attaches the CV in the same step as creating the Application', async () => {
      const job = repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      const fileId = await uploadCv(samplePdf());

      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));

      expect(repository.applications).toHaveLength(1);
      expect(repository.file(fileId)).toMatchObject({
        jobId: job.job.id,
        status: 'uploaded',
        applicationId: expect.stringMatching(/^application-/),
        uploadedAt: expect.any(Date),
      });
    });

    it('lets an optional CV be skipped', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await expect(
        service.submit('acme', 'backend', applicant()),
      ).resolves.toEqual({
        received: true,
      });
      expect(repository.applications).toHaveLength(1);
    });

    it('lets a job with no CV take applications without one', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'off' });

      await expect(
        service.submit('acme', 'backend', applicant()),
      ).resolves.toEqual({
        received: true,
      });
    });

    it('refuses a missing required CV with a field error on the CV', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'required' });

      const error = await service
        .submit('acme', 'backend', applicant())
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        errors: [{ path: 'cvFileId', message: 'Upload your CV to apply.' }],
      });
      expect(repository.applications).toHaveLength(0);
    });

    it('refuses a CV on a job that does not ask for one', async () => {
      const job = repository.seedJob({ slug: 'backend', cvMode: 'off' });
      repository.seedPendingFile(
        job.job.id,
        '11111111-1111-4111-8111-111111111111',
      );

      const error = await service
        .submit(
          'acme',
          'backend',
          applicant({ cvFileId: '11111111-1111-4111-8111-111111111111' }),
        )
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        errors: [{ path: 'cvFileId' }],
      });
      expect(
        repository.file('11111111-1111-4111-8111-111111111111')?.status,
      ).toBe('pending');
    });

    it('reports a missing CV together with problems in the answers', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'required' });

      const error = await service
        .submit(
          'acme',
          'backend',
          applicant({ answers: { 'not-a-question': 'x' } }),
        )
        .catch((e: unknown) => e);

      const { errors } = (error as BadRequestException).getResponse() as {
        errors: Array<{ path: string }>;
      };
      expect(errors.map((e) => e.path).sort()).toEqual([
        'cvFileId',
        'not-a-question',
      ]);
    });

    it('points a file conflict at the CV, so the form can ask for it again', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      const error = await service
        .submit(
          'acme',
          'backend',
          applicant({ cvFileId: '44444444-4444-4444-8444-444444444444' }),
        )
        .catch((e: unknown) => e);

      expect((error as ConflictException).getResponse()).toMatchObject({
        errors: [{ path: 'cvFileId' }],
      });
    });

    it("refuses another job's file with a conflict and creates no Application", async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      const other = repository.seedJob({ slug: 'design', cvMode: 'optional' });
      repository.seedPendingFile(
        other.job.id,
        '22222222-2222-4222-8222-222222222222',
      );

      await expect(
        service.submit(
          'acme',
          'backend',
          applicant({ cvFileId: '22222222-2222-4222-8222-222222222222' }),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.applications).toHaveLength(0);
      expect(
        repository.file('22222222-2222-4222-8222-222222222222')?.status,
      ).toBe('pending');
    });

    it('refuses a file id that does not exist with a conflict', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await expect(
        service.submit(
          'acme',
          'backend',
          applicant({ cvFileId: '33333333-3333-4333-8333-333333333333' }),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses a file that already belongs to another Application', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      const fileId = await uploadCv(samplePdf());
      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));

      await expect(
        service.submit(
          'acme',
          'backend',
          applicant({
            email: 'grace@example.com',
            phone: '+201001234568',
            cvFileId: fileId,
          }),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.applications).toHaveLength(1);
      // The first Application's CV is untouched: its object was never a candidate for cleanup.
      expect(storage.deleted).toEqual([]);
      expect(repository.file(fileId)?.status).toBe('uploaded');
    });

    it('leaves the file pending when the person already applied, so a retry can reuse it', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      await service.submit('acme', 'backend', applicant());
      const fileId = await uploadCv(samplePdf());

      await expect(
        service.submit('acme', 'backend', applicant({ cvFileId: fileId })),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.file(fileId)?.status).toBe('pending');
      expect(storage.has(repository.file(fileId)!.storageKey)).toBe(true);

      await service.submit(
        'acme',
        'backend',
        applicant({
          email: 'grace@example.com',
          phone: '+201001234568',
          cvFileId: fileId,
        }),
      );
      expect(repository.file(fileId)?.status).toBe('uploaded');
    });

    it('leaves the file pending when the answers are invalid', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      const fileId = await uploadCv(samplePdf());

      await expect(
        service.submit(
          'acme',
          'backend',
          applicant({ cvFileId: fileId, answers: { 'not-a-question': 'x' } }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.file(fileId)?.status).toBe('pending');
      // Nothing was wrong with the file, so it is not even looked at, let alone removed.
      expect(storage.reads).toEqual([]);
      expect(storage.deleted).toEqual([]);

      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));
      expect(repository.file(fileId)?.status).toBe('uploaded');
    });

    it('does not save a bot submission or touch its file', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      const { fileId } = await service.createUpload('acme', 'backend', pdf);

      await service.submit(
        'acme',
        'backend',
        applicant({ cvFileId: fileId, website: 'spam.test' }),
      );

      expect(repository.applications).toHaveLength(0);
      expect(repository.file(fileId)?.status).toBe('pending');
    });
  });

  // The browser's word about a file (name, type, size) is not trusted: at submit the bucket object
  // is checked against what was declared and against its own leading bytes (ticket 04).
  describe('submit: checking the uploaded file', () => {
    const DOCX =
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    /** Submits and returns what the applicant is told, as the Nest exception it becomes. */
    async function submitRefused(fileId: string) {
      const error = await service
        .submit('acme', 'backend', applicant({ cvFileId: fileId }))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      return (error as BadRequestException).getResponse() as {
        errors: Array<{ path: string; message: string }>;
      };
    }

    /** The refusal every failed check ends in: gone from the bucket, gone from the table, no Application. */
    function expectRemoved(fileId: string, storageKey: string) {
      expect(repository.file(fileId)).toBeUndefined();
      expect(storage.has(storageKey)).toBe(false);
      expect(storage.deleted).toEqual([storageKey]);
      expect(repository.applications).toHaveLength(0);
    }

    beforeEach(() => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
    });

    it('stores the type found in the bytes, not the one the browser declared', async () => {
      // Declared (and named) as a PDF, but the bytes are a real DOCX: both are allowed, and the row says what it is.
      const fileId = await uploadCv(sampleDocx(), { contentType: CV_PDF_TYPE });

      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));

      expect(repository.file(fileId)).toMatchObject({
        status: 'uploaded',
        mimeType: DOCX,
        originalName: 'cv.pdf',
      });
    });

    it('accepts a real PDF and records its type', async () => {
      const fileId = await uploadCv(samplePdf());

      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));

      expect(repository.file(fileId)).toMatchObject({
        status: 'uploaded',
        mimeType: CV_PDF_TYPE,
      });
    });

    it('recognises a big DOCX after reading only its first bytes', async () => {
      const docx = sampleDocx({ extraBytes: 4 * SNIFF_BYTES });
      const fileId = await uploadCv(docx, { contentType: DOCX });

      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));

      expect(repository.file(fileId)?.mimeType).toBe(DOCX);
      expect(storage.reads).toEqual([
        { key: repository.file(fileId)!.storageKey, length: SNIFF_BYTES },
      ]);
    });

    it('accepts a PDF with a blank line before its header', async () => {
      const fileId = await uploadCv(Buffer.concat([Buffer.from('\r\n'), samplePdf()]));

      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));

      expect(repository.file(fileId)).toMatchObject({ status: 'uploaded', mimeType: CV_PDF_TYPE });
    });

    it('accepts a DOCX that only the whole file shows to be one', async () => {
      const docx = sampleDocxCutInContentTypes(SNIFF_BYTES);
      const fileId = await uploadCv(docx, { contentType: DOCX });

      await service.submit('acme', 'backend', applicant({ cvFileId: fileId }));

      expect(repository.file(fileId)).toMatchObject({ status: 'uploaded', mimeType: DOCX });
      const key = repository.file(fileId)!.storageKey;
      expect(storage.reads).toEqual([
        { key, length: SNIFF_BYTES },
        { key, length: docx.length },
      ]);
    });

    it('refuses a big plain zip after reading it whole once', async () => {
      const zip = sampleZip({ extraBytes: 2 * SNIFF_BYTES });
      const fileId = await uploadCv(zip);
      const storageKey = repository.file(fileId)!.storageKey;

      const { errors } = await submitRefused(fileId);

      expect(errors).toEqual([
        {
          path: 'cvFileId',
          message: "That file isn't really a PDF or DOCX. Upload your CV as a PDF or DOCX file.",
        },
      ]);
      expectRemoved(fileId, storageKey);
      expect(storage.reads.map((read) => read.length)).toEqual([SNIFF_BYTES, zip.length]);
    });

    it('does not read a small zip twice: the first read already held all of it', async () => {
      const fileId = await uploadCv(sampleZip());

      await submitRefused(fileId);

      expect(storage.reads).toHaveLength(1);
    });

    it('removes nothing when reading the whole file fails, and the same submit works later', async () => {
      const fileId = await uploadCv(sampleDocxCutInContentTypes(SNIFF_BYTES), { contentType: DOCX });
      const submit = () => service.submit('acme', 'backend', applicant({ cvFileId: fileId }));
      storage.failWholeReads = true;

      const failure = await submit().catch((e: unknown) => e);

      expect(failure).toBeInstanceOf(Error);
      expect(failure).not.toBeInstanceOf(BadRequestException);
      expect(storage.deleted).toEqual([]);
      expect(repository.file(fileId)).toMatchObject({ status: 'pending' });
      expect(repository.applications).toHaveLength(0);

      storage.failWholeReads = false;
      await submit();

      expect(repository.file(fileId)).toMatchObject({ status: 'uploaded', mimeType: DOCX });
    });

    describe('when the bucket is slow', () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        // Vitest's fake timers leave this one alone.
        vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
          const controller = new AbortController();
          setTimeout(() => controller.abort(), ms);
          return controller.signal;
        });
      });

      afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
      });

      /** Submits a CV whose type only the whole file shows, and lets `ms` pass. Null while still waiting. */
      async function submitFor(ms: number): Promise<{ fileId: string; failure: unknown } | null> {
        const fileId = await uploadCv(sampleDocxCutInContentTypes(SNIFF_BYTES), { contentType: DOCX });
        let outcome: { fileId: string; failure: unknown } | null = null;
        void service.submit('acme', 'backend', applicant({ cvFileId: fileId })).then(
          () => (outcome = { fileId, failure: null }),
          (failure: unknown) => (outcome = { fileId, failure }),
        );
        await vi.advanceTimersByTimeAsync(ms);
        return outcome;
      }

      function expectNothingRemoved({ fileId, failure }: { fileId: string; failure: unknown }) {
        expect(failure).toBeInstanceOf(Error);
        expect(failure).not.toBeInstanceOf(BadRequestException);
        expect(storage.deleted).toEqual([]);
        expect(repository.file(fileId)).toMatchObject({ status: 'pending' });
        expect(repository.applications).toHaveLength(0);
      }

      it('gives up on the first look after 30 seconds and removes nothing', async () => {
        storage.firstLookTakesMs = 120_000;

        const outcome = await submitFor(30_000);

        expect(outcome).not.toBeNull();
        expectNothingRemoved(outcome!);
      });

      it('gives the first look and the whole read 30 seconds together, and removes nothing', async () => {
        storage.firstLookTakesMs = 20_000;
        storage.wholeReadTakesMs = 15_000;

        const outcome = await submitFor(30_000);

        expect(outcome).not.toBeNull();
        expectNothingRemoved(outcome!);
        expect(storage.reads).toHaveLength(2);
      });

      it('accepts a file that both reads get through within the 30 seconds', async () => {
        storage.firstLookTakesMs = 3_000;
        storage.wholeReadTakesMs = 25_000;

        const outcome = await submitFor(29_000);

        expect(outcome?.failure).toBeNull();
        expect(repository.file(outcome!.fileId)).toMatchObject({ status: 'uploaded', mimeType: DOCX });
      });
    });

    it.each([
      ['a Windows program', sampleWindowsExecutable],
      ['a Linux program', sampleLinuxExecutable],
      ['a zip that is not a Word document', () => sampleZip()],
      ['plain text', () => Buffer.from('I am definitely a PDF, trust me.')],
    ])(
      'refuses %s renamed to cv.pdf, with a field error on the CV',
      async (_name, make) => {
        const fileId = await uploadCv(make());
        const storageKey = repository.file(fileId)!.storageKey;

        const { errors } = await submitRefused(fileId);

        expect(errors).toEqual([
          {
            path: 'cvFileId',
            message: expect.stringContaining('PDF or DOCX'),
          },
        ]);
        expectRemoved(fileId, storageKey);
      },
    );

    it('refuses an object cut short, declared at its full size', async () => {
      const pdfBytes = samplePdf();
      const fileId = await uploadCv(pdfBytes.subarray(0, pdfBytes.length - 20), {
        declaredSize: pdfBytes.length,
      });
      const storageKey = repository.file(fileId)!.storageKey;

      const { errors } = await submitRefused(fileId);

      expect(errors).toEqual([
        { path: 'cvFileId', message: expect.stringContaining('upload') },
      ]);
      expectRemoved(fileId, storageKey);
    });

    it('refuses an object bigger than declared, though its bytes are a real PDF', async () => {
      const pdfBytes = samplePdf();
      const fileId = await uploadCv(pdfBytes, {
        declaredSize: pdfBytes.length - 1,
      });
      const storageKey = repository.file(fileId)!.storageKey;

      await submitRefused(fileId);

      expectRemoved(fileId, storageKey);
    });

    it('refuses an upload that never reached the bucket', async () => {
      const { fileId } = await service.createUpload('acme', 'backend', pdf);
      const storageKey = repository.file(fileId)!.storageKey;

      const { errors } = await submitRefused(fileId);

      expect(errors).toEqual([
        { path: 'cvFileId', message: "Your CV didn't finish uploading. Upload it again." },
      ]);
      expect(repository.file(fileId)).toBeUndefined();
      expect(repository.applications).toHaveLength(0);
      expect(storage.has(storageKey)).toBe(false);
    });

    it('refuses a required CV that fails the check, so no Application is made without one', async () => {
      repository.seedJob({ slug: 'strict', cvMode: 'required' });
      const { fileId } = await service.createUpload('acme', 'strict', pdf);
      storage.put(repository.file(fileId)!.storageKey, sampleWindowsExecutable());

      await expect(
        service.submit('acme', 'strict', applicant({ cvFileId: fileId })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.applications).toHaveLength(0);
    });

    it('lets the applicant upload again and apply after a refusal', async () => {
      const bad = await uploadCv(sampleWindowsExecutable());
      await submitRefused(bad);

      const good = await uploadCv(samplePdf());
      await service.submit('acme', 'backend', applicant({ cvFileId: good }));

      expect(repository.applications).toHaveLength(1);
      expect(repository.file(good)?.status).toBe('uploaded');
    });

    it('still tells the applicant when the bucket cannot delete, and keeps the row so it can be found later', async () => {
      const fileId = await uploadCv(sampleWindowsExecutable());
      storage.failDeletes = true;

      const { errors } = await submitRefused(fileId);

      expect(errors[0]).toMatchObject({ path: 'cvFileId' });
      expect(repository.file(fileId)).toMatchObject({ status: 'pending' });
    });
  });

  // File questions (Attachments): the answer to the question is the file's id, and the question's
  // own limits decide what may be uploaded for it.
  describe('Attachments', () => {
    const SAMPLE = 'a1111111-1111-4111-8111-111111111111'; // required: documents and images, 2 MB
    const PHOTO = 'b2222222-2222-4222-8222-222222222222'; // optional: images only, 1 MB
    const ABOUT = 'c3333333-3333-4333-8333-333333333333'; // not a file question
    const fields: FormFields = [
      {
        key: SAMPLE,
        type: 'file',
        label: 'Work sample',
        helpText: null,
        required: true,
        config: { kinds: ['document', 'image'], maxSizeMb: 2, maxDurationSeconds: null },
      },
      {
        key: PHOTO,
        type: 'file',
        label: 'Photo',
        helpText: null,
        required: false,
        config: { kinds: ['image'], maxSizeMb: 1, maxDurationSeconds: null },
      },
      {
        key: ABOUT,
        type: 'short_text',
        label: 'About you',
        helpText: null,
        required: false,
        config: { maxLength: 100 },
      },
    ];

    const image = (fieldKey: string, overrides: Record<string, unknown> = {}) =>
      ({
        purpose: 'answer',
        fieldKey,
        originalName: 'work.png',
        contentType: 'image/png',
        sizeBytes: 2048,
        ...overrides,
      }) as Parameters<ApplicationsService['createUpload']>[2];

    /** What the apply page does for a file question: ask for an upload, then PUT the bytes. */
    async function uploadAttachment(
      fieldKey: string,
      bytes: Uint8Array,
      options: {
        slug?: string;
        contentType?: string;
        name?: string;
        declaredSize?: number;
      } = {},
    ): Promise<string> {
      const { fileId } = await service.createUpload(
        'acme',
        options.slug ?? 'backend',
        image(fieldKey, {
          contentType: options.contentType ?? 'image/png',
          originalName: options.name ?? 'work.png',
          sizeBytes: options.declaredSize ?? bytes.length,
        }),
      );
      storage.put(repository.file(fileId)!.storageKey, bytes);
      return fileId;
    }

    async function createUploadError(slug: string, dto: Parameters<ApplicationsService['createUpload']>[2]) {
      const error = await service.createUpload('acme', slug, dto).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(storage.requests).toEqual([]);
      return (error as BadRequestException).getResponse() as {
        errors: Array<{ path: string; message: string }>;
      };
    }

    beforeEach(() => {
      repository.seedJob({ slug: 'backend', cvMode: 'off', fields });
    });

    describe('createUpload', () => {
      it('hands the browser a file id and a URL for the file it declared, for that question', async () => {
        const upload = await service.createUpload('acme', 'backend', image(SAMPLE));

        expect(upload.contentType).toBe('image/png');
        expect(storage.requests).toEqual([
          {
            target: { companyId: 'company-1', jobId: 'job-backend', fileId: upload.fileId },
            declared: { contentType: 'image/png', sizeBytes: 2048 },
          },
        ]);
        expect(repository.file(upload.fileId)).toMatchObject({
          purpose: 'answer',
          fieldKey: SAMPLE,
          originalName: 'work.png',
          status: 'pending',
          applicationId: null,
          storageKey: `companies/company-1/jobs/job-backend/files/${upload.fileId}`,
        });
      });

      it('works when the form does not ask for a CV', async () => {
        await expect(service.createUpload('acme', 'backend', image(SAMPLE))).resolves.toBeDefined();
      });

      it.each([
        ['a PDF', 'application/pdf'],
        ['a DOCX', CV_DOCX_TYPE],
        ['a JPEG', 'image/jpeg'],
        ['a WebP', 'image/webp'],
      ])('accepts %s where documents and images are allowed', async (_name, contentType) => {
        await expect(service.createUpload('acme', 'backend', image(SAMPLE, { contentType }))).resolves.toBeDefined();
      });

      it('accepts a file of exactly the limit', async () => {
        await expect(
          service.createUpload('acme', 'backend', image(SAMPLE, { sizeBytes: 2 * MB })),
        ).resolves.toBeDefined();
      });

      it('refuses a file over the question limit, saying which property is wrong', async () => {
        const { errors } = await createUploadError('backend', image(SAMPLE, { sizeBytes: 2 * MB + 1 }));

        expect(errors).toEqual([{ path: 'sizeBytes', message: 'This file must be 2 MB or smaller.' }]);
      });

      it('uses the limit of the question it is for, not another one', async () => {
        const { errors } = await createUploadError('backend', image(PHOTO, { sizeBytes: 1 * MB + 1 }));

        expect(errors[0]).toMatchObject({ path: 'sizeBytes', message: 'This file must be 1 MB or smaller.' });
      });

      it.each(['video/mp4', 'audio/mpeg', 'image/svg+xml', 'image/gif', 'text/html', ''])(
        'refuses the declared type %j',
        async (contentType) => {
          const { errors } = await createUploadError('backend', image(SAMPLE, { contentType }));

          expect(errors).toMatchObject([{ path: 'contentType' }]);
        },
      );

      it('refuses a type the question does not accept, though another question does', async () => {
        const { errors } = await createUploadError('backend', image(PHOTO, { contentType: 'application/pdf' }));

        expect(errors).toEqual([{ path: 'contentType', message: 'Upload a JPEG, PNG or WebP file.' }]);
      });

      it('refuses an empty file', async () => {
        const { errors } = await createUploadError('backend', image(SAMPLE, { sizeBytes: 0 }));

        expect(errors).toMatchObject([{ path: 'sizeBytes' }]);
      });

      it.each([
        ['a question that is not on the form', 'd4444444-4444-4444-8444-444444444444'],
        ['a question that is not a file question', ABOUT],
      ])('refuses %s', async (_name, fieldKey) => {
        const { errors } = await createUploadError('backend', image(fieldKey));

        expect(errors).toMatchObject([{ path: 'fieldKey' }]);
      });

      it("refuses another job's question", async () => {
        repository.seedJob({ slug: 'design', cvMode: 'off', fields: [] });

        const { errors } = await createUploadError('design', image(SAMPLE));

        expect(errors).toMatchObject([{ path: 'fieldKey' }]);
      });

      it('refuses a closed job', async () => {
        repository.seedJob({ slug: 'closed', cvMode: 'off', open: false, fields });

        await expect(service.createUpload('acme', 'closed', image(SAMPLE))).rejects.toBeInstanceOf(NotFoundException);
        expect(storage.requests).toEqual([]);
      });
    });

    describe('submit', () => {
      it('attaches the file to the Application and stores the file id as the answer', async () => {
        const fileId = await uploadAttachment(SAMPLE, samplePng());

        await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: fileId } }));

        expect(repository.applications).toHaveLength(1);
        expect(repository.applications[0]).toMatchObject({
          answers: { [SAMPLE]: fileId },
          files: [{ id: fileId, purpose: 'answer', fieldKey: SAMPLE, mimeType: 'image/png' }],
        });
        expect(repository.file(fileId)).toMatchObject({
          status: 'uploaded',
          applicationId: expect.stringMatching(/^application-/),
          fieldKey: SAMPLE,
          mimeType: 'image/png',
        });
      });

      it('attaches an Attachment and the CV together', async () => {
        repository.seedJob({ slug: 'both', cvMode: 'required', fields });
        const cvBytes = samplePdf();
        const { fileId: cv } = await service.createUpload('acme', 'both', { ...pdf, sizeBytes: cvBytes.length });
        storage.put(repository.file(cv)!.storageKey, cvBytes);
        const sample = await uploadAttachment(SAMPLE, samplePng(), { slug: 'both' });

        await service.submit('acme', 'both', applicant({ cvFileId: cv, answers: { [SAMPLE]: sample } }));

        expect(repository.file(cv)).toMatchObject({ status: 'uploaded', purpose: 'cv', fieldKey: null });
        expect(repository.file(sample)).toMatchObject({ status: 'uploaded', purpose: 'answer', fieldKey: SAMPLE });
      });

      it('still attaches the CV and the Attachments of an Application that is auto-rejected', async () => {
        const WORKS_WEEKENDS = 'e5555555-5555-4555-8555-555555555555';
        repository.seedJob({
          slug: 'screened',
          cvMode: 'required',
          fields: [
            {
              key: WORKS_WEEKENDS,
              type: 'yes_no',
              label: 'Can you work weekends?',
              helpText: null,
              required: true,
              config: {},
            },
            fields[0]!,
          ],
          screeningRules: [
            {
              id: 'b9999999-9999-4999-8999-999999999999',
              questionKey: WORKS_WEEKENDS,
              outcome: 'reject',
              condition: { type: 'yes_no', answer: true },
            },
          ],
        });
        const cvBytes = samplePdf();
        const { fileId: cv } = await service.createUpload('acme', 'screened', { ...pdf, sizeBytes: cvBytes.length });
        storage.put(repository.file(cv)!.storageKey, cvBytes);
        const sample = await uploadAttachment(SAMPLE, samplePng(), { slug: 'screened' });

        await service.submit(
          'acme',
          'screened',
          applicant({ cvFileId: cv, answers: { [WORKS_WEEKENDS]: false, [SAMPLE]: sample } }),
        );

        // Rejected by the Screening rule...
        expect(repository.applications).toHaveLength(1);
        expect(repository.applications[0]).toMatchObject({
          status: 'rejected',
          stageId: 'stage-rejected',
          events: [{ type: 'applied' }, { type: 'auto_rejected', data: { rules: [{ questionKey: WORKS_WEEKENDS }] } }],
        });
        // ...yet the files are kept with it, so a recruiter can still open them.
        expect(repository.applications[0]!.files.map((file) => file.id).sort()).toEqual([cv, sample].sort());
        expect(repository.file(cv)).toMatchObject({
          status: 'uploaded',
          purpose: 'cv',
          applicationId: expect.stringMatching(/^application-/),
        });
        expect(repository.file(sample)).toMatchObject({
          status: 'uploaded',
          purpose: 'answer',
          applicationId: expect.stringMatching(/^application-/),
        });
        expect(storage.deleted).toEqual([]);
      });

      it('records the type found in the bytes, whatever the browser declared', async () => {
        // Declared as a PNG, but the bytes are a real JPEG.
        const fileId = await uploadAttachment(SAMPLE, sampleJpeg(), { contentType: 'image/png' });

        await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: fileId } }));

        expect(repository.file(fileId)?.mimeType).toBe('image/jpeg');
      });

      it.each([
        ['a JPEG', sampleJpeg, 'image/jpeg'],
        ['a WebP', sampleWebp, 'image/webp'],
        ['a PDF', samplePdf, 'application/pdf'],
        ['a DOCX', sampleDocx, CV_DOCX_TYPE],
      ])('accepts %s where documents and images are allowed', async (_name, make, mimeType) => {
        const fileId = await uploadAttachment(SAMPLE, make(), { contentType: mimeType });

        await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: fileId } }));

        expect(repository.file(fileId)).toMatchObject({ status: 'uploaded', mimeType });
      });

      describe('required and optional questions', () => {
        it('refuses a missing required file with a field error on the question', async () => {
          const error = await service.submit('acme', 'backend', applicant()).catch((e: unknown) => e);

          expect(error).toBeInstanceOf(BadRequestException);
          expect((error as BadRequestException).getResponse()).toMatchObject({
            errors: [{ path: SAMPLE, message: 'This question needs an answer.' }],
          });
          expect(repository.applications).toHaveLength(0);
        });

        it('lets an optional file question stay empty', async () => {
          const fileId = await uploadAttachment(SAMPLE, samplePng());

          await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: fileId } }));

          expect(repository.applications[0]!.files.map((f) => f.fieldKey)).toEqual([SAMPLE]);
        });

        it('refuses an answer that is not a file id', async () => {
          const error = await service
            .submit('acme', 'backend', applicant({ answers: { [SAMPLE]: 'my-portfolio.pdf' } }))
            .catch((e: unknown) => e);

          expect((error as BadRequestException).getResponse()).toMatchObject({
            errors: [{ path: SAMPLE, message: 'Upload a file.' }],
          });
        });
      });

      describe("a file that doesn't belong as the answer", () => {
        const refusedFor = async (answers: Record<string, unknown>) => {
          const error = await service.submit('acme', 'backend', applicant({ answers })).catch((e: unknown) => e);
          expect(error).toBeInstanceOf(ConflictException);
          expect(repository.applications).toHaveLength(0);
          return (error as ConflictException).getResponse() as { errors: Array<{ path: string }> };
        };

        it("is refused when it was uploaded for a different question, pointing at the answer's question", async () => {
          const photo = await uploadAttachment(PHOTO, samplePng());

          const { errors } = await refusedFor({ [SAMPLE]: photo });

          expect(errors).toEqual([{ path: SAMPLE, message: expect.any(String) }]);
          expect(repository.file(photo)?.status).toBe('pending');
        });

        it("is refused when it belongs to another job's form", async () => {
          const other = repository.seedJob({ slug: 'design', cvMode: 'off', fields });
          repository.seedPendingFile(other.job.id, 'e5555555-5555-4555-8555-555555555555', { fieldKey: SAMPLE });

          const { errors } = await refusedFor({ [SAMPLE]: 'e5555555-5555-4555-8555-555555555555' });

          expect(errors[0]!.path).toBe(SAMPLE);
          expect(repository.file('e5555555-5555-4555-8555-555555555555')?.status).toBe('pending');
          expect(storage.deleted).toEqual([]);
        });

        it('is refused when it is this job\'s CV', async () => {
          repository.seedJob({ slug: 'both', cvMode: 'optional', fields });
          const { fileId: cv } = await service.createUpload('acme', 'both', pdf);

          const error = await service
            .submit('acme', 'both', applicant({ answers: { [SAMPLE]: cv } }))
            .catch((e: unknown) => e);

          expect(error).toBeInstanceOf(ConflictException);
          expect(repository.applications).toHaveLength(0);
        });

        it('is refused when the id does not exist', async () => {
          await refusedFor({ [SAMPLE]: 'f6666666-6666-4666-8666-666666666666' });
        });

        it('is refused when one file is given as the answer to two questions', async () => {
          const fileId = await uploadAttachment(PHOTO, samplePng());

          await refusedFor({ [SAMPLE]: fileId, [PHOTO]: fileId });
        });

        it('is refused when it already belongs to another Application', async () => {
          const fileId = await uploadAttachment(SAMPLE, samplePng());
          await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: fileId } }));

          await expect(
            service.submit(
              'acme',
              'backend',
              applicant({ email: 'grace@example.com', phone: '+201001234568', answers: { [SAMPLE]: fileId } }),
            ),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(repository.applications).toHaveLength(1);
          expect(storage.deleted).toEqual([]);
        });

        it('is refused, naming the right question, when another submit takes it first', async () => {
          const fileId = await uploadAttachment(SAMPLE, samplePng());
          repository.raceOnFile = fileId;

          const { errors } = await refusedFor({ [SAMPLE]: fileId });

          expect(errors).toEqual([{ path: SAMPLE, message: expect.any(String) }]);
        });

        it('leaves the CV pending when an Attachment cannot be attached, so nothing is half-saved', async () => {
          repository.seedJob({ slug: 'both', cvMode: 'optional', fields });
          const { fileId: cv } = await service.createUpload('acme', 'both', { ...pdf, sizeBytes: samplePdf().length });
          storage.put(repository.file(cv)!.storageKey, samplePdf());
          const photo = await uploadAttachment(PHOTO, samplePng(), { slug: 'both' });

          await expect(
            service.submit('acme', 'both', applicant({ cvFileId: cv, answers: { [SAMPLE]: photo } })),
          ).rejects.toBeInstanceOf(ConflictException);

          expect(repository.applications).toHaveLength(0);
          expect(repository.file(cv)?.status).toBe('pending');
        });
      });

      describe('checking the uploaded file against the question', () => {
        async function submitRefused(fileId: string) {
          const error = await service
            .submit('acme', 'backend', applicant({ answers: { [SAMPLE]: fileId } }))
            .catch((e: unknown) => e);
          expect(error).toBeInstanceOf(BadRequestException);
          return (error as BadRequestException).getResponse() as {
            errors: Array<{ path: string; message: string }>;
          };
        }

        it.each([
          ['a Windows program', sampleWindowsExecutable],
          ['a Linux program', sampleLinuxExecutable],
          ['a zip that is not a Word document', () => sampleZip()],
          ['an SVG with script in it', sampleSvg],
          ['plain text', () => Buffer.from('I am definitely a picture, trust me.')],
        ])('refuses %s renamed to work.png, with a field error on the question', async (_name, make) => {
          const fileId = await uploadAttachment(SAMPLE, make());
          const storageKey = repository.file(fileId)!.storageKey;

          const { errors } = await submitRefused(fileId);

          expect(errors).toEqual([{ path: SAMPLE, message: expect.stringContaining('PDF, DOCX, JPEG, PNG or WebP') }]);
          expect(repository.file(fileId)).toBeUndefined();
          expect(storage.deleted).toEqual([storageKey]);
          expect(repository.applications).toHaveLength(0);
        });

        it('refuses bytes of a kind this question does not accept, even though the browser declared an allowed type', async () => {
          // PHOTO takes images only; a real PDF declared as a PNG is not one.
          const fileId = await uploadAttachment(PHOTO, samplePdf(), { contentType: 'image/png' });
          const storageKey = repository.file(fileId)!.storageKey;

          const sample = await uploadAttachment(SAMPLE, samplePng());
          const refused = await service
            .submit('acme', 'backend', applicant({ answers: { [SAMPLE]: sample, [PHOTO]: fileId } }))
            .catch((e: unknown) => e);

          expect(refused).toBeInstanceOf(BadRequestException);
          expect((refused as BadRequestException).getResponse()).toMatchObject({
            errors: [{ path: PHOTO, message: expect.stringContaining('JPEG, PNG or WebP') }],
          });
          expect(storage.deleted).toEqual([storageKey]);
          expect(repository.file(sample)?.status).toBe('pending');
        });

        it('refuses an object cut short, declared at its full size', async () => {
          const png = samplePng();
          const fileId = await uploadAttachment(SAMPLE, png.subarray(0, png.length - 5), {
            declaredSize: png.length,
          });
          const storageKey = repository.file(fileId)!.storageKey;

          const { errors } = await submitRefused(fileId);

          expect(errors).toEqual([{ path: SAMPLE, message: expect.stringContaining('upload') }]);
          expect(storage.deleted).toEqual([storageKey]);
        });

        it('refuses an upload that never reached the bucket', async () => {
          const { fileId } = await service.createUpload('acme', 'backend', image(SAMPLE));

          const { errors } = await submitRefused(fileId);

          expect(errors[0]).toMatchObject({ path: SAMPLE });
          expect(repository.file(fileId)).toBeUndefined();
        });

        it('checks several files at once and reports them in the order of the form, the CV first', async () => {
          repository.seedJob({ slug: 'both', cvMode: 'required', fields });
          const cvBytes = samplePdf();
          const { fileId: cv } = await service.createUpload('acme', 'both', {
            ...pdf,
            sizeBytes: cvBytes.length,
          });
          storage.put(repository.file(cv)!.storageKey, cvBytes.subarray(0, cvBytes.length - 1));
          const sample = await uploadAttachment(SAMPLE, sampleWindowsExecutable(), { slug: 'both' });
          const { fileId: photo } = await service.createUpload('acme', 'both', image(PHOTO));
          // No read answers until all three are waiting, and the last asked answers first.
          storage.holdReadsUntil = 3;

          const refused = await service
            .submit(
              'acme',
              'both',
              applicant({ cvFileId: cv, answers: { [SAMPLE]: sample, [PHOTO]: photo } }),
            )
            .catch((e: unknown) => e);

          expect((refused as BadRequestException).getResponse()).toMatchObject({
            errors: [
              { path: 'cvFileId', message: "Your CV didn't finish uploading. Upload it again." },
              { path: SAMPLE, message: expect.stringContaining("isn't really the kind") },
              { path: PHOTO, message: "Your file didn't finish uploading. Upload it again." },
            ],
          });
          expect([cv, sample, photo].map((id) => repository.file(id))).toEqual([
            undefined,
            undefined,
            undefined,
          ]);
          expect(repository.applications).toHaveLength(0);
        });

        it('removes nothing when the bucket does not answer, not even a bad file beside it, and the same submit works later', async () => {
          const sample = await uploadAttachment(SAMPLE, samplePdf(), { contentType: CV_PDF_TYPE });
          const photo = await uploadAttachment(PHOTO, sampleWindowsExecutable());
          const sampleKey = repository.file(sample)!.storageKey;
          const photoKey = repository.file(photo)!.storageKey;
          const submit = (answers: Record<string, string>) =>
            service.submit('acme', 'backend', applicant({ answers }));
          storage.failReadsOf = sampleKey;

          const failure = await submit({ [SAMPLE]: sample, [PHOTO]: photo }).catch((e: unknown) => e);

          // Not a field error: the applicant is not told that a file is bad.
          expect(failure).toBeInstanceOf(Error);
          expect(failure).not.toBeInstanceOf(BadRequestException);
          expect(storage.deleted).toEqual([]);
          expect(storage.has(sampleKey)).toBe(true);
          expect(storage.has(photoKey)).toBe(true);
          expect(repository.file(sample)).toMatchObject({ status: 'pending' });
          expect(repository.file(photo)).toMatchObject({ status: 'pending' });
          expect(repository.applications).toHaveLength(0);

          storage.failReadsOf = null;
          await submit({ [SAMPLE]: sample });

          expect(repository.file(sample)).toMatchObject({ status: 'uploaded' });
          expect(repository.applications).toHaveLength(1);
        });

        it('reads whole files one after the other when two in one submit need it', async () => {
          repository.seedJob({ slug: 'both', cvMode: 'required', fields });
          const cvBytes = sampleDocxCutInContentTypes(SNIFF_BYTES);
          const { fileId: cv } = await service.createUpload('acme', 'both', {
            ...pdf,
            contentType: CV_DOCX_TYPE,
            sizeBytes: cvBytes.length,
          });
          storage.put(repository.file(cv)!.storageKey, cvBytes);
          const sample = await uploadAttachment(SAMPLE, sampleDocxCutInContentTypes(SNIFF_BYTES), {
            slug: 'both',
            contentType: CV_DOCX_TYPE,
          });

          await service.submit('acme', 'both', applicant({ cvFileId: cv, answers: { [SAMPLE]: sample } }));

          expect(repository.file(cv)).toMatchObject({ status: 'uploaded', mimeType: CV_DOCX_TYPE });
          expect(repository.file(sample)).toMatchObject({ status: 'uploaded', mimeType: CV_DOCX_TYPE });
          expect(storage.reads.filter((read) => read.length > SNIFF_BYTES)).toHaveLength(2);
          expect(storage.mostWholeReadsAtOnce).toBe(1);
        });

        it('never reads a zip whole for a question that takes only images', async () => {
          const photo = await uploadAttachment(PHOTO, sampleZip({ extraBytes: 2 * SNIFF_BYTES }));
          const sample = await uploadAttachment(SAMPLE, samplePng());

          await expect(
            service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: sample, [PHOTO]: photo } })),
          ).rejects.toBeInstanceOf(BadRequestException);

          expect(repository.file(photo)).toBeUndefined();
          expect(storage.reads.every((read) => read.length === SNIFF_BYTES)).toBe(true);
        });

        it('attaches several good files at once, each with its own type', async () => {
          const sample = await uploadAttachment(SAMPLE, samplePdf(), { contentType: CV_PDF_TYPE });
          const photo = await uploadAttachment(PHOTO, samplePng());
          storage.holdReadsUntil = 2;

          await service.submit(
            'acme',
            'backend',
            applicant({ answers: { [SAMPLE]: sample, [PHOTO]: photo } }),
          );

          expect(repository.file(sample)).toMatchObject({ status: 'uploaded', mimeType: CV_PDF_TYPE });
          expect(repository.file(photo)).toMatchObject({ status: 'uploaded', mimeType: 'image/png' });
        });

        it('lets the applicant upload again and apply after a refusal', async () => {
          const bad = await uploadAttachment(SAMPLE, sampleWindowsExecutable());
          await submitRefused(bad);

          const good = await uploadAttachment(SAMPLE, samplePng());
          await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: good } }));

          expect(repository.file(good)?.status).toBe('uploaded');
        });

        it('leaves the file pending when the person already applied, so a retry can reuse it', async () => {
          const first = await uploadAttachment(SAMPLE, samplePng());
          await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: first } }));
          const second = await uploadAttachment(SAMPLE, samplePng());

          await expect(
            service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: second } })),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(repository.file(second)?.status).toBe('pending');
          expect(storage.has(repository.file(second)!.storageKey)).toBe(true);
        });

        it('leaves the file pending when other answers are invalid', async () => {
          const fileId = await uploadAttachment(SAMPLE, samplePng());

          await expect(
            service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: fileId, [ABOUT]: 'x'.repeat(101) } })),
          ).rejects.toBeInstanceOf(BadRequestException);

          expect(repository.file(fileId)?.status).toBe('pending');
          expect(storage.reads).toEqual([]);
        });
      });
    });

    describe('getPublicJob', () => {
      it('shows applicants the limits of a file question, so their browser can check files first', async () => {
        const job = await service.getPublicJob('acme', 'backend');

        expect(job.fields.filter((f) => f.type === 'file')).toMatchObject([
          { key: SAMPLE, config: { kinds: ['document', 'image'], maxSizeMb: 2, maxDurationSeconds: null } },
          { key: PHOTO, config: { kinds: ['image'], maxSizeMb: 1, maxDurationSeconds: null } },
        ]);
      });
    });
  });

  // A published version is never checked again, so it can allow more than a new form may.
  describe('a form published when file questions could allow more', () => {
    const CLIP = 'd1111111-1111-4111-8111-111111111111'; // video, 100 MB
    const SAMPLE = 'e2222222-2222-4222-8222-222222222222'; // documents, 20 MB
    const file = (key: string, config: Extract<FormFields[number], { type: 'file' }>['config']) => ({
      key,
      type: 'file' as const,
      label: 'File',
      helpText: null,
      required: false,
      config,
    });

    beforeEach(() => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'off',
        fields: [
          file(CLIP, { kinds: ['video'], maxSizeMb: 100, maxDurationSeconds: 60 }),
          file(SAMPLE, { kinds: ['document'], maxSizeMb: 20, maxDurationSeconds: null }),
        ],
      });
    });

    async function upload(fieldKey: string, bytes: Uint8Array, contentType: string, durationSeconds?: number) {
      const { fileId } = await service.createUpload('acme', 'backend', {
        purpose: 'answer',
        fieldKey,
        originalName: 'file',
        contentType,
        sizeBytes: bytes.length,
        durationSeconds,
      });
      storage.put(repository.file(fileId)!.storageKey, bytes);
      return fileId;
    }

    it('still takes a video and a document over the limits of new forms', async () => {
      const clip = await upload(CLIP, sampleMp4({ extraBytes: 26 * MB }), 'video/mp4', 30);
      const sample = await upload(SAMPLE, sampleDocx({ extraBytes: 12 * MB }), CV_DOCX_TYPE);

      await service.submit('acme', 'backend', applicant({ answers: { [CLIP]: clip, [SAMPLE]: sample } }));

      expect(repository.file(clip)).toMatchObject({ status: 'uploaded', mimeType: 'video/mp4' });
      expect(repository.file(sample)).toMatchObject({ status: 'uploaded', mimeType: CV_DOCX_TYPE });
    });

    it.each([12, 19])('accepts a Word file of %i MB that only the whole file shows to be one', async (sizeMb) => {
      const docx = sampleDocxCutInContentTypes(SNIFF_BYTES, { extraBytes: sizeMb * MB });
      const sample = await upload(SAMPLE, docx, CV_DOCX_TYPE);

      await service.submit('acme', 'backend', applicant({ answers: { [SAMPLE]: sample } }));

      expect(repository.file(sample)).toMatchObject({ status: 'uploaded', mimeType: CV_DOCX_TYPE });
      expect(storage.reads.map((read) => read.length)).toEqual([SNIFF_BYTES, docx.length]);
    });
  });

  // Video and audio Attachments (ticket 09): the browser declares the length it read from the file,
  // the server checks it against the question and stores it (it does not re-measure it), and the
  // bytes must be one of the formats the question allows.
  describe('video and audio Attachments', () => {
    const CLIP = 'a7777777-7777-4777-8777-777777777777'; // video, 25 MB, 60 s
    const VOICE = 'b8888888-8888-4888-8888-888888888888'; // audio, 25 MB, 90 s
    const SAMPLE = 'c9999999-9999-4999-8999-999999999999'; // documents and video, 100 MB, 30 s
    const fields: FormFields = [
      {
        key: CLIP,
        type: 'file',
        label: 'Intro video',
        helpText: null,
        required: false,
        config: { kinds: ['video'], maxSizeMb: 25, maxDurationSeconds: 60 },
      },
      {
        key: VOICE,
        type: 'file',
        label: 'Voice note',
        helpText: null,
        required: false,
        config: { kinds: ['audio'], maxSizeMb: 25, maxDurationSeconds: 90 },
      },
      {
        key: SAMPLE,
        type: 'file',
        label: 'Sample',
        helpText: null,
        required: false,
        config: { kinds: ['document', 'video'], maxSizeMb: 100, maxDurationSeconds: 30 },
      },
    ];

    const request = (fieldKey: string, overrides: Record<string, unknown> = {}) =>
      ({
        purpose: 'answer',
        fieldKey,
        originalName: 'intro.mp4',
        contentType: 'video/mp4',
        sizeBytes: 5 * MB,
        durationSeconds: 45,
        ...overrides,
      }) as Parameters<ApplicationsService['createUpload']>[2];

    async function upload(fieldKey: string, bytes: Uint8Array, overrides: Record<string, unknown> = {}) {
      const { fileId } = await service.createUpload(
        'acme',
        'backend',
        request(fieldKey, { sizeBytes: bytes.length, ...overrides }),
      );
      storage.put(repository.file(fileId)!.storageKey, bytes);
      return fileId;
    }

    async function refusedUpload(dto: Parameters<ApplicationsService['createUpload']>[2]) {
      const error = await service.createUpload('acme', 'backend', dto).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(storage.requests).toEqual([]);
      return (error as BadRequestException).getResponse() as {
        errors: Array<{ path: string; message: string }>;
      };
    }

    beforeEach(() => {
      repository.seedJob({ slug: 'backend', cvMode: 'off', fields });
    });

    describe('createUpload', () => {
      it('stores the declared length on the pending file', async () => {
        const upload = await service.createUpload('acme', 'backend', request(CLIP, { durationSeconds: 42 }));

        expect(repository.file(upload.fileId)).toMatchObject({
          fieldKey: CLIP,
          mimeType: 'video/mp4',
          durationSeconds: 42,
          status: 'pending',
        });
        expect(storage.requests[0]!.declared).toEqual({ contentType: 'video/mp4', sizeBytes: 5 * MB });
      });

      it('accepts a file of exactly the length limit', async () => {
        await expect(service.createUpload('acme', 'backend', request(CLIP, { durationSeconds: 60 }))).resolves.toBeDefined();
      });

      it('refuses a file longer than the question allows, saying the allowed length', async () => {
        const { errors } = await refusedUpload(request(CLIP, { durationSeconds: 61 }));

        expect(errors).toEqual([{ path: 'durationSeconds', message: 'This file must be 1 minute or shorter.' }]);
      });

      it("uses the length limit of the question the file is for", async () => {
        const { errors } = await refusedUpload(
          request(VOICE, { contentType: 'audio/mpeg', durationSeconds: 91 }),
        );

        expect(errors).toEqual([
          { path: 'durationSeconds', message: 'This file must be 1 minute 30 seconds or shorter.' },
        ]);
      });

      it('refuses video or audio declared without a length', async () => {
        const { errors } = await refusedUpload(request(CLIP, { durationSeconds: undefined }));

        expect(errors).toMatchObject([{ path: 'durationSeconds' }]);
      });

      it.each([
        ['video/mp4', CLIP, 'video/mp4'],
        ['video/quicktime', CLIP, 'video/quicktime'],
        ['video/webm', CLIP, 'video/webm'],
        ['audio/mpeg', VOICE, 'audio/mpeg'],
        ['audio/mp4', VOICE, 'audio/mp4'],
        ['audio/wav', VOICE, 'audio/wav'],
        ['audio/ogg', VOICE, 'audio/ogg'],
        ['audio/webm', VOICE, 'audio/webm'],
        // Other names the browser may use for the same formats.
        ['audio/x-m4a', VOICE, 'audio/mp4'],
        ['audio/x-wav', VOICE, 'audio/wav'],
        ['audio/mp3', VOICE, 'audio/mpeg'],
        // A WebM or MP4 recording may be sound only; an audio question takes it under its audio type.
        ['video/webm', VOICE, 'audio/webm'],
        ['video/mp4', VOICE, 'audio/mp4'],
      ])('accepts the declared type %s for %j, pinning %s on the upload', async (declared, fieldKey, pinned) => {
        const upload = await service.createUpload('acme', 'backend', request(fieldKey, { contentType: declared }));

        expect(upload.contentType).toBe(pinned);
        expect(storage.requests[0]!.declared.contentType).toBe(pinned);
        expect(repository.file(upload.fileId)?.mimeType).toBe(pinned);
      });

      it.each([
        ['audio/mpeg', CLIP],
        ['audio/webm', CLIP],
        ['video/quicktime', VOICE],
        ['video/x-matroska', CLIP],
        ['video/3gpp', CLIP],
        ['audio/flac', VOICE],
        ['application/pdf', CLIP],
      ])('refuses the declared type %s for %j', async (contentType, fieldKey) => {
        const { errors } = await refusedUpload(request(fieldKey, { contentType }));

        expect(errors).toMatchObject([{ path: 'contentType' }]);
      });

      it('names the video formats the question accepts when refusing a type', async () => {
        const { errors } = await refusedUpload(request(CLIP, { contentType: 'audio/mpeg' }));

        expect(errors[0]!.message).toBe('Upload an MP4, MOV or WebM file.');
      });

      it('refuses a video over the size limit before looking at its length', async () => {
        const { errors } = await refusedUpload(request(CLIP, { sizeBytes: 25 * MB + 1, durationSeconds: 5000 }));

        expect(errors).toMatchObject([{ path: 'sizeBytes' }]);
      });

      it('keeps no length on a document in a question that also takes video', async () => {
        const upload = await service.createUpload(
          'acme',
          'backend',
          request(SAMPLE, { contentType: 'application/pdf', originalName: 'cv.pdf', durationSeconds: undefined }),
        );

        expect(repository.file(upload.fileId)?.durationSeconds ?? null).toBeNull();
      });

      it('ignores a length sent with a document rather than storing it', async () => {
        const upload = await service.createUpload(
          'acme',
          'backend',
          request(SAMPLE, { contentType: 'application/pdf', originalName: 'cv.pdf', durationSeconds: 999 }),
        );

        expect(repository.file(upload.fileId)?.durationSeconds ?? null).toBeNull();
      });
    });

    describe('submit: the bytes must be one of the question\'s formats', () => {
      const submitAnswer = (fieldKey: string, fileId: string) =>
        service.submit('acme', 'backend', applicant({ answers: { [fieldKey]: fileId } }));

      it.each([
        ['an MP4', CLIP, sampleMp4, 'video/mp4', 'video/mp4'],
        ['a MOV', CLIP, sampleMov, 'video/quicktime', 'video/quicktime'],
        ['a WebM video', CLIP, () => sampleWebm('video'), 'video/webm', 'video/webm'],
        ['an MP3', VOICE, sampleMp3, 'audio/mpeg', 'audio/mpeg'],
        ['an M4A', VOICE, sampleM4a, 'audio/mp4', 'audio/mp4'],
        ['a WAV', VOICE, () => sampleWav(), 'audio/wav', 'audio/wav'],
        ['an OGG (Vorbis)', VOICE, () => sampleOgg('vorbis'), 'audio/ogg', 'audio/ogg'],
        ['an OGG (Opus)', VOICE, () => sampleOgg('opus'), 'audio/ogg', 'audio/ogg'],
        // file-type calls these video/*, but the question asked for sound, so that is how they are stored.
        ['a WebM with only audio', VOICE, () => sampleWebm('audio'), 'audio/webm', 'audio/webm'],
        ['an audio-only MP4 (brand mp42)', VOICE, sampleM4aWithMp4Brand, 'audio/mp4', 'audio/mp4'],
      ])('accepts %s and stores the type that fits the question', async (_name, fieldKey, make, declared, stored) => {
        const fileId = await upload(fieldKey, make(), { contentType: declared, durationSeconds: 30 });

        await submitAnswer(fieldKey, fileId);

        expect(repository.file(fileId)).toMatchObject({ status: 'uploaded', mimeType: stored, durationSeconds: 30 });
      });

      it('stores a WebM as video where the question takes video as well as documents', async () => {
        const fileId = await upload(SAMPLE, sampleWebm('video'), { contentType: 'video/webm', durationSeconds: 20 });

        await submitAnswer(SAMPLE, fileId);

        expect(repository.file(fileId)?.mimeType).toBe('video/webm');
      });

      it('records the type found in the bytes, whatever the browser declared', async () => {
        // Declared as an MP4, but the bytes are a QuickTime movie.
        const fileId = await upload(CLIP, sampleMov(), { contentType: 'video/mp4' });

        await submitAnswer(CLIP, fileId);

        expect(repository.file(fileId)?.mimeType).toBe('video/quicktime');
      });

      it('accepts a big MP4 from only its first bytes', async () => {
        const big = sampleMp4({ extraBytes: 2 * SNIFF_BYTES });
        const fileId = await upload(CLIP, big);

        await submitAnswer(CLIP, fileId);

        expect(repository.file(fileId)?.status).toBe('uploaded');
        expect(storage.reads.at(-1)).toEqual({ key: repository.file(fileId)!.storageKey, length: SNIFF_BYTES });
      });

      describe('a file that is not what it says', () => {
        async function refused(fieldKey: string, fileId: string) {
          const error = await submitAnswer(fieldKey, fileId).catch((e: unknown) => e);
          expect(error).toBeInstanceOf(BadRequestException);
          expect(repository.file(fileId)).toBeUndefined();
          expect(repository.applications).toHaveLength(0);
          return (error as BadRequestException).getResponse() as { errors: Array<{ path: string; message: string }> };
        }

        it.each([
          ['a zip', CLIP, () => sampleZip(), 'video/mp4'],
          ['a Windows program', CLIP, sampleWindowsExecutable, 'video/mp4'],
          ['a PDF', VOICE, samplePdf, 'audio/mpeg'],
          ['an M4A sent as a video', CLIP, sampleM4a, 'video/mp4'],
          ['a MOV sent as audio', VOICE, sampleMov, 'audio/mp4'],
        ])('refuses %s, with a field error on the question and the object deleted', async (_name, fieldKey, make, declared) => {
          const fileId = await upload(fieldKey, make(), { contentType: declared });
          const storageKey = repository.file(fileId)!.storageKey;

          const { errors } = await refused(fieldKey, fileId);

          expect(errors).toEqual([{ path: fieldKey, message: expect.stringContaining('really') }]);
          expect(storage.deleted).toEqual([storageKey]);
        });

        it.each([
          ['video', CLIP, 'video/mp4'],
          ['audio', VOICE, 'audio/mpeg'],
        ])('never reads a zip whole for a question that takes only %s', async (_kind, fieldKey, declared) => {
          const fileId = await upload(fieldKey, sampleZip({ extraBytes: 2 * SNIFF_BYTES }), { contentType: declared });

          await refused(fieldKey, fileId);

          expect(storage.reads.map((read) => read.length)).toEqual([SNIFF_BYTES]);
        });

        it('does not read a zip of more than 20 MB whole, though the old question takes documents and video of that size', async () => {
          // SAMPLE takes documents and video up to 100 MB, as forms published before one kind per question can.
          const fileId = await upload(SAMPLE, sampleZip({ extraBytes: 20 * MB }), { contentType: 'video/mp4', durationSeconds: 20 });

          await refused(SAMPLE, fileId);

          expect(storage.reads.map((read) => read.length)).toEqual([SNIFF_BYTES]);
        });

        it('names the formats the question accepts', async () => {
          const fileId = await upload(CLIP, sampleZip(), { contentType: 'video/mp4' });

          const { errors } = await refused(CLIP, fileId);

          expect(errors[0]!.message).toBe(
            "That file isn't really the kind it claims to be. Upload an MP4, MOV or WebM file.",
          );
        });
      });
    });
  });

  // The conditional UPDATE itself is SQL, checked against the dev database.
  describe("submit: the job's last application date", () => {
    const HOUR = 60 * 60 * 1000;

    async function submitAfter(lastApplicationAt?: Date) {
      repository.seedJob({ slug: 'backend', cvMode: 'off', lastApplicationAt });
      await service.submit('acme', 'backend', applicant());
      return repository.applications[0]!.refreshLastApplicationAt;
    }

    it('is written for the first Application to a job', async () => {
      expect(await submitAfter()).toBe(true);
    });

    it('is written when the stored date is more than 12 hours old', async () => {
      expect(await submitAfter(new Date(Date.now() - 13 * HOUR))).toBe(true);
    });

    it('is left alone when the stored date is newer than that', async () => {
      expect(await submitAfter(new Date(Date.now() - 11 * HOUR))).toBe(false);
    });
  });

  describe('a full Job', () => {
    const FULL = { status: 409, response: { errorCode: JOB_FULL_CODE, message: JOB_FULL_MESSAGE } };
    const CV = 'c1111111-1111-4111-8111-111111111111';

    /** An open job that already holds this many Applications. */
    function seedHolding(count: number, options: Partial<Parameters<typeof repository.seedJob>[0]> = {}) {
      const job = repository.seedJob({ slug: 'backend', cvMode: 'off', ...options });
      repository.seedApplications(job, count);
      return job;
    }
    const submit = (overrides: Partial<SubmitApplicationDto> = {}) =>
      service.submit('acme', 'backend', applicant(overrides));
    const grace = { email: 'grace@example.com', phone: '+201001234568' };

    it('takes the 99th Application without a word about being full', async () => {
      seedHolding(98);

      await expect(submit()).resolves.toEqual({ received: true });
      expect(repository.applications).toHaveLength(1);
    });

    it('takes the 100th and says that the Job is now full', async () => {
      seedHolding(99);

      await expect(submit()).resolves.toEqual({ received: true, full: true });
      expect(repository.applications).toHaveLength(1);
    });

    it('refuses the 101st with a code of its own', async () => {
      seedHolding(100);

      await expect(submit()).rejects.toMatchObject(FULL);
      expect(repository.applications).toEqual([]);
    });

    it('counts a rejected Application like any other', async () => {
      const question = 'e5555555-5555-4555-8555-555555555555';
      seedHolding(99, {
        fields: [{ key: question, type: 'yes_no', label: 'Nights?', helpText: null, required: true, config: {} }],
        screeningRules: [
          {
            id: 'b1111111-1111-4111-8111-111111111111',
            questionKey: question,
            outcome: 'reject',
            condition: { type: 'yes_no', answer: true },
          },
        ],
      });

      await expect(submit({ answers: { [question]: false } })).resolves.toEqual({ received: true, full: true });
      expect(repository.applications[0]!.status).toBe('rejected');
      await expect(submit({ ...grace, answers: { [question]: true } })).rejects.toMatchObject(FULL);
    });

    it('takes both of two that arrive together at 99, and says that the Job is full', async () => {
      seedHolding(99);

      const answers = await Promise.all([submit(), submit(grace)]);

      expect(repository.applications).toHaveLength(2);
      expect(answers).toContainEqual({ received: true, full: true });
      await expect(submit({ email: 'joan@example.com', phone: '+201001234569' })).rejects.toMatchObject(FULL);
    });

    it('refuses before it looks at the answers or the files', async () => {
      const job = seedHolding(100, { cvMode: 'required' });
      repository.seedPendingFile(job.job.id, CV);

      // While there is room, the first is a 400 for the missing CV, and the second for a file that isn't there.
      await expect(submit()).rejects.toMatchObject(FULL);
      await expect(submit({ cvFileId: CV })).rejects.toMatchObject(FULL);
      expect(repository.file(CV)).toMatchObject({ status: 'pending' });
    });

    it('answers a filled-in hidden field as before, and never says that the Job is full', async () => {
      seedHolding(100);

      await expect(submit({ website: 'spam.test' })).resolves.toEqual({ received: true });
      expect(repository.applications).toEqual([]);
    });

    it('refuses an upload link, before it looks at the file', async () => {
      seedHolding(100, { cvMode: 'optional' });

      await expect(service.createUpload('acme', 'backend', pdf)).rejects.toMatchObject(FULL);
      await expect(service.createUpload('acme', 'backend', { ...pdf, sizeBytes: 50 * MB })).rejects.toMatchObject(FULL);
      expect(storage.requests).toEqual([]);
    });

    it('still gives an upload link at 99', async () => {
      seedHolding(99, { cvMode: 'optional' });

      await expect(service.createUpload('acme', 'backend', pdf)).resolves.toHaveProperty('fileId');
    });

    it.each([
      [99, false],
      [100, true],
      [102, true],
    ])('says on the public Job whether it is full, at %i Applications', async (count, full) => {
      seedHolding(count);

      await expect(service.getPublicJob('acme', 'backend')).resolves.toMatchObject({ job: { title: 'backend' }, full });
    });

    it('stays on the public page of its Company', async () => {
      seedHolding(100);

      const { jobs } = await service.listCompanyJobs('acme');
      expect(jobs.map((job) => job.slug)).toEqual(['backend']);
    });

    it('still says that a saved Application was received when the count after it fails', async () => {
      const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      seedHolding(99);
      repository.countFailsAt = 2;

      await expect(submit()).resolves.toEqual({ received: true });
      expect(repository.applications).toHaveLength(1);
      expect(error).toHaveBeenCalledOnce();
      error.mockRestore();
    });
  });

  describe('getPublicJob', () => {
    it('carries the CV setting and never an upload URL', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'required' });

      const job = await service.getPublicJob('acme', 'backend');

      expect(job.cvMode).toBe('required');
      expect(JSON.stringify(job)).not.toContain('signed');
    });
  });

  // Screening rules (.scratch/screening-rules/spec.md, ticket 04): the Job's rules decide the stage at
  // submit; a reject moves the Application, a flag marks it (ticket 05).
  describe('submit: Screening rules', () => {
    const WEEKENDS = 'e5555555-5555-4555-8555-555555555555';
    const LEVEL = 'e6666666-6666-4666-8666-666666666666';
    const JUNIOR = 'a1111111-1111-4111-8111-111111111111';
    const SENIOR = 'a2222222-2222-4222-8222-222222222222';
    const YEARS = 'e7777777-7777-4777-8777-777777777777';
    const RULE_WEEKENDS = 'b1111111-1111-4111-8111-111111111111';
    const RULE_LEVEL = 'b2222222-2222-4222-8222-222222222222';
    const RULE_YEARS = 'b3333333-3333-4333-8333-333333333333';

    const fields = [
      { key: WEEKENDS, type: 'yes_no', label: 'Can you work weekends?', helpText: null, required: true, config: {} },
      {
        key: LEVEL,
        type: 'single_select',
        label: 'Level',
        helpText: null,
        required: true,
        config: {
          options: [
            { id: JUNIOR, label: 'Junior' },
            { id: SENIOR, label: 'Senior' },
          ],
        },
      },
      {
        key: YEARS,
        type: 'number',
        label: 'Years of experience',
        helpText: null,
        required: false,
        config: { min: null, max: null, integerOnly: true },
      },
    ] as FormFields;

    const weekendsRule: ScreeningRule = {
      id: RULE_WEEKENDS,
      questionKey: WEEKENDS,
      outcome: 'reject',
      condition: { type: 'yes_no', answer: true },
    };
    const levelRule: ScreeningRule = {
      id: RULE_LEVEL,
      questionKey: LEVEL,
      outcome: 'reject',
      condition: { type: 'single_select', op: 'in', optionIds: [SENIOR] },
    };
    const yearsRule: ScreeningRule = {
      id: RULE_YEARS,
      questionKey: YEARS,
      outcome: 'reject',
      condition: { type: 'number', op: 'min', value: 5 },
    };

    const seed = (rules: ScreeningRule[]) =>
      repository.seedJob({ slug: 'screened', cvMode: 'off', fields, screeningRules: rules });
    const submit = (answers: Record<string, unknown>) =>
      service.submit(
        'acme',
        'screened',
        applicant({ answers: { [WEEKENDS]: true, [LEVEL]: SENIOR, ...answers } as never }),
      );

    it('sends an Application to Rejected when a reject rule fires, with the rules and reasons on the event', async () => {
      seed([weekendsRule]);

      await submit({ [WEEKENDS]: false });

      expect(repository.applications).toHaveLength(1);
      expect(repository.applications[0]).toMatchObject({
        status: 'rejected',
        stageId: 'stage-rejected',
        events: [
          { type: 'applied', fromStageId: null, toStageId: 'stage-applied' },
          {
            type: 'auto_rejected',
            fromStageId: 'stage-applied',
            toStageId: 'stage-rejected',
            data: {
              rules: [
                {
                  ruleId: RULE_WEEKENDS,
                  questionKey: WEEKENDS,
                  questionLabel: 'Can you work weekends?',
                  outcome: 'reject',
                  reason: 'Can you work weekends? was No, expected Yes',
                },
              ],
            },
          },
        ],
      });
    });

    // A condition states the acceptable answers; the rule fires outside it.
    it.each([
      ['in', [SENIOR]],
      ['not_in', [JUNIOR]],
    ] as const)('rejects on a single-select %s rule when the answer is outside it', async (op, optionIds) => {
      seed([{ ...levelRule, condition: { type: 'single_select', op, optionIds: [...optionIds] } }]);

      await submit({ [LEVEL]: JUNIOR });

      expect(repository.applications[0]).toMatchObject({ status: 'rejected', stageId: 'stage-rejected' });
    });

    it('does not reject on a single-select rule when the answer is acceptable', async () => {
      seed([levelRule]);

      await submit({ [LEVEL]: SENIOR });

      expect(repository.applications[0]).toMatchObject({ status: 'active' });
    });

    it('lists every reject rule that fired', async () => {
      seed([weekendsRule, yearsRule]);

      await submit({ [WEEKENDS]: false, [YEARS]: 2 });

      const rejected = repository.applications[0]!.events[1]!;
      expect(rejected.type).toBe('auto_rejected');
      expect(
        (rejected.data as unknown as { rules: Array<{ ruleId: string }> }).rules.map((rule) => rule.ruleId),
      ).toEqual([RULE_WEEKENDS, RULE_YEARS]);
    });

    it('never fires on a skipped optional question', async () => {
      seed([yearsRule]);

      await submit({});

      expect(repository.applications[0]).toMatchObject({ status: 'active', stageId: 'stage-applied' });
    });

    it('places the Application as before when no rule fires', async () => {
      seed([weekendsRule, levelRule, yearsRule]);

      await submit({ [YEARS]: 8 });

      expect(repository.applications[0]).toMatchObject({ status: 'active', stageId: 'stage-applied' });
      expect(repository.applications[0]!.events.map((event) => event.type)).toEqual(['applied']);
    });

    it('places the Application as before when the Job has no rules', async () => {
      seed([]);

      await submit({ [WEEKENDS]: false });

      expect(repository.applications[0]).toMatchObject({ status: 'active', stageId: 'stage-applied' });
    });

    // The overview lists these as New until someone moves them, without reading the events.
    it.each([
      ['a reject rule fires', 'reject', false, true],
      ['a flag rule fires', 'flag', false, false],
      ['no rule fires', 'reject', true, false],
    ] as const)('says whether screening rejected the Application: %s', async (_case, outcome, answer, expected) => {
      seed([{ ...weekendsRule, outcome }]);

      await submit({ [WEEKENDS]: answer });

      expect(repository.applications[0]!.screeningRejected).toBe(expected);
    });

    it('flag only: leaves the Application where it started, with the flag stored and a flagged event', async () => {
      seed([{ ...weekendsRule, outcome: 'flag' }]);

      await submit({ [WEEKENDS]: false });

      const flag = {
        ruleId: RULE_WEEKENDS,
        questionKey: WEEKENDS,
        questionLabel: 'Can you work weekends?',
        reason: 'Can you work weekends? was No, expected Yes',
      };
      expect(repository.applications[0]).toMatchObject({
        status: 'active',
        stageId: 'stage-applied',
        flags: [flag],
        events: [
          { type: 'applied' },
          { type: 'flagged', fromStageId: null, toStageId: 'stage-applied', data: { rules: [flag] } },
        ],
      });
    });

    it('reject plus flag: rejected, with auto_rejected carrying only the reject and flagged the flag', async () => {
      seed([{ ...yearsRule, outcome: 'flag' }, weekendsRule]);

      await submit({ [WEEKENDS]: false, [YEARS]: 1 });

      const application = repository.applications[0]!;
      expect(application).toMatchObject({ status: 'rejected', stageId: 'stage-rejected' });
      expect(application.events.map((event) => event.type)).toEqual(['applied', 'auto_rejected', 'flagged']);
      const [, rejected, flagged] = application.events;
      expect((rejected!.data as { rules: Array<{ ruleId: string }> }).rules.map((r) => r.ruleId)).toEqual([
        RULE_WEEKENDS,
      ]);
      expect(flagged).toMatchObject({
        fromStageId: null,
        toStageId: 'stage-rejected',
        data: { rules: [{ ruleId: RULE_YEARS, reason: 'Years of experience was 1, minimum 5' }] },
      });
      expect(application.flags.map((flag) => flag.ruleId)).toEqual([RULE_YEARS]);
    });

    it('stores flags as [] and writes no flagged event when no rule fires', async () => {
      seed([{ ...weekendsRule, outcome: 'flag' }]);

      await submit({ [WEEKENDS]: true });

      expect(repository.applications[0]!.flags).toEqual([]);
      expect(repository.applications[0]!.events.map((event) => event.type)).toEqual(['applied']);
    });

    it('stores [] flags for a reject-only outcome', async () => {
      seed([weekendsRule]);

      await submit({ [WEEKENDS]: false });

      expect(repository.applications[0]!.flags).toEqual([]);
      expect(repository.applications[0]!.events.map((event) => event.type)).toEqual(['applied', 'auto_rejected']);
    });

    it('lists every flag that fired, in rule order', async () => {
      seed([
        { ...weekendsRule, outcome: 'flag' },
        { ...yearsRule, outcome: 'flag' },
      ]);

      await submit({ [WEEKENDS]: false, [YEARS]: 2 });

      expect(repository.applications[0]!.flags.map((flag) => flag.ruleId)).toEqual([RULE_WEEKENDS, RULE_YEARS]);
    });

    it('accepts an Application on a stored form that still has the retired reject settings, and never serves them', async () => {
      // Saved before ADR-0005: the API reads stored versions without parsing them.
      const old = fields.map((field) =>
        field.key === WEEKENDS
          ? { ...field, config: { rejectWhen: false } }
          : field.key === LEVEL
            ? { ...field, config: { ...(field.config as object), rejectOptionIds: [JUNIOR] } }
            : field,
      ) as unknown as FormFields;
      repository.seedJob({ slug: 'old', cvMode: 'off', fields: old });

      const page = await service.getPublicJob('acme', 'old');
      expect(JSON.stringify(page)).not.toMatch(/rejectWhen|rejectOptionIds/);

      await service.submit(
        'acme',
        'old',
        applicant({ answers: { [WEEKENDS]: false, [LEVEL]: JUNIOR } as never }),
      );

      expect(repository.applications[0]).toMatchObject({ status: 'active', stageId: 'stage-applied' });
    });

    it('leaves a past Application as it was when the rules change afterwards', async () => {
      const job = seed([weekendsRule]);
      await submit({ [WEEKENDS]: false });
      const before = structuredClone(repository.applications[0]);

      job.screeningRules = [];

      expect(repository.applications[0]).toEqual(before);
    });

    it('keeps the stored flags when the rules are edited or deleted afterwards', async () => {
      const job = seed([{ ...weekendsRule, outcome: 'flag' }]);
      await submit({ [WEEKENDS]: false });
      const before = structuredClone(repository.applications[0]!.flags);

      job.screeningRules = [{ ...weekendsRule, outcome: 'flag', condition: { type: 'yes_no', answer: false } }];
      expect(repository.applications[0]!.flags).toEqual(before);
      job.screeningRules = [];

      expect(repository.applications[0]!.flags).toEqual(before);
      expect(before).toHaveLength(1);
    });

    it('returns no rules, reasons or flags from any public route', async () => {
      seed([weekendsRule, levelRule, { ...yearsRule, outcome: 'flag' }]);

      const payloads = [
        await service.getPublicJob('acme', 'screened'),
        await service.listCompanyJobs('acme'),
        await service.getCompanyBranding('acme'),
        await submit({ [WEEKENDS]: false, [YEARS]: 1 }),
      ];

      for (const payload of payloads) {
        expect(JSON.stringify(payload)).not.toMatch(
          /screeningRules|reason|expected Yes|ruleId|outcome|flags|flagged|minimum 5/,
        );
      }
    });
  });

  // CV text (ADR-0006, ticket 04): saved with the Application, derived on the server, never read back.
  // The cv_texts table's CASCADE and UNIQUE rules are checked against a real database by hand.
  describe('CV text', () => {
    const linkedinKey = '5d1f6b8e-0a4c-4c0e-9a57-0d2f7a3b9e11';
    const linkedinQuestion = {
      key: linkedinKey,
      type: 'url',
      label: 'Profile',
      helpText: null,
      required: false,
      presetKey: 'contact.linkedin_url',
      config: {},
    } as FormFields[number];
    const cv = [
      'Sara Hassan',
      'sara.hassan@example.com | +20 100 123 4567 | linkedin.com/in/sara-hassan',
      'Backend engineer with several years of experience building and running services.',
      'Led a small team and shipped features used by thousands of people every week.',
    ].join('\n');

    async function submitWithCv(
      cvText?: SubmitApplicationDto['cvText'],
      overrides: Partial<SubmitApplicationDto> = {},
    ) {
      const fileId = await uploadCv(samplePdf());
      await service.submit(
        'acme',
        'backend',
        applicant({ cvFileId: fileId, ...(cvText ? { cvText } : {}), ...overrides }),
      );
      return fileId;
    }

    it('stores one row with the status, text and extractor version, and still creates the Application', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      const fileId = await submitWithCv({ text: cv, status: 'readable' });

      expect(repository.applications).toHaveLength(1);
      expect(repository.cvTexts).toHaveLength(1);
      expect(repository.cvTexts[0]).toMatchObject({
        fileId,
        status: 'readable',
        text: cv,
        extractorVersion: CV_EXTRACTOR_VERSION,
      });
    });

    it("derives the result with the shared extractor from the stored text and the form version's fields", async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional', fields: [linkedinQuestion] });

      await submitWithCv({ text: cv, status: 'readable' });

      const expected = extractContactSuggestions(cv, [linkedinQuestion]);
      expect(expected.answers[linkedinKey]).toBeDefined();
      expect(repository.cvTexts[0]?.result).toEqual(expected);
    });

    it('stores a failed row with empty text when the browser sent no text', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await submitWithCv();

      expect(repository.applications).toHaveLength(1);
      expect(repository.cvTexts).toMatchObject([{ status: 'failed', text: '', result: { answers: {} } }]);
    });

    it('keeps a failed claim, and recomputes readable versus unreadable from the text', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await submitWithCv({ text: '', status: 'failed' });
      await submitWithCv({ text: 'too short to be a CV', status: 'readable' }, {
        email: 'b@example.com',
        phone: '+201001234568',
      });

      expect(repository.cvTexts.map((row) => row.status)).toEqual(['failed', 'unreadable']);
    });

    it('cuts oversize text at the cap without failing the submit', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await submitWithCv({ text: 'a'.repeat(CV_TEXT_CAP + 500), status: 'readable' });

      expect(repository.applications).toHaveLength(1);
      expect(repository.cvTexts[0]?.text).toHaveLength(CV_TEXT_CAP);
      expect(repository.cvTexts[0]?.status).toBe('readable');
    });

    it('stores nothing when there is no CV, even if a text was sent', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await service.submit('acme', 'backend', applicant({ cvText: { text: cv, status: 'readable' } }));

      expect(repository.applications).toHaveLength(1);
      expect(repository.cvTexts).toEqual([]);
    });

    it('ignores the text when the form takes no CV', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'off' });

      await service.submit('acme', 'backend', applicant({ cvText: { text: cv, status: 'readable' } }));

      expect(repository.applications).toHaveLength(1);
      expect(repository.cvTexts).toEqual([]);
    });

    it('leaves no row when the submit is refused, and a retry stores one', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      await service.submit('acme', 'backend', applicant());
      const fileId = await uploadCv(samplePdf());
      const body = applicant({ cvFileId: fileId, cvText: { text: cv, status: 'readable' } });

      await expect(service.submit('acme', 'backend', body)).rejects.toBeInstanceOf(ConflictException);
      expect(repository.cvTexts).toEqual([]);

      await service.submit('acme', 'backend', { ...body, email: 'grace@example.com', phone: '+201001234568' });
      expect(repository.cvTexts).toHaveLength(1);
    });

    it('leaves no row when the answers are invalid or the file is refused', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      const fileId = await uploadCv(samplePdf());
      const cvText = { text: cv, status: 'readable' } as const;

      await expect(
        service.submit('acme', 'backend', applicant({ cvFileId: fileId, cvText, answers: { nope: 'x' } })),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.submit(
          'acme',
          'backend',
          applicant({ cvFileId: '11111111-1111-4111-8111-111111111111', cvText }),
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(repository.cvTexts).toEqual([]);
    });
  });

  // CV text is internal (spec: "visible to no Member"). The public routes build their payloads field
  // by field; this pins that neither the text nor what was derived from it is in any of them.
  describe('Requirement result', () => {
    const goId = '6f1b7f0e-3c53-4d6e-9a53-0c7e2f6a1a01';
    const sqlId = '6f1b7f0e-3c53-4d6e-9a53-0c7e2f6a1a02';
    const goRequirement: Requirement = { id: goId, text: 'Writes Go', tier: 'must_have', keywords: ['Go', 'Golang'] };
    const sqlRequirement: Requirement = { id: sqlId, text: 'Knows SQL', tier: 'nice_to_have', keywords: ['SQL'] };
    const cvWithGo =
      'Backend engineer. Built and operated services in Golang and shipped them to production for several years, leading a small team.';

    async function submitCv(cvText?: SubmitApplicationDto['cvText']) {
      const fileId = await uploadCv(samplePdf());
      return service.submit('acme', 'backend', applicant({ cvFileId: fileId, ...(cvText ? { cvText } : {}) }));
    }

    it('stores the result against the version it was checked with, in the same submit', async () => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'optional',
        requirements: { version: 3, list: [goRequirement, sqlRequirement] },
      });

      await expect(submitCv({ text: cvWithGo, status: 'readable' })).resolves.toEqual({ received: true });

      expect(repository.applications).toHaveLength(1);
      expect(repository.requirementResults).toEqual([
        {
          version: 3,
          results: {
            [goId]: { matched: true, terms: ['Golang'] },
            [sqlId]: { matched: false, terms: [] },
          },
          missedMustHave: false,
          mustHavesMatched: 1,
          niceToHavesMatched: 0,
        },
      ]);
    });

    it('marks a missed must-have', async () => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'optional',
        requirements: { version: 1, list: [goRequirement] },
      });

      await submitCv({ text: 'Frontend engineer with several years of React and TypeScript experience on large applications, leading a small team.', status: 'readable' });

      expect(repository.requirementResults).toMatchObject([{ version: 1, missedMustHave: true }]);
    });

    it('stores how many must-haves and nice-to-haves matched, without the keyword-less ones', async () => {
      const more = (n: number, tier: Requirement['tier'], keywords: string[]): Requirement => ({
        id: `6f1b7f0e-3c53-4d6e-9a53-0c7e2f6a1b0${n}`,
        text: `Requirement ${n}`,
        tier,
        keywords,
      });
      const list = [
        goRequirement,
        more(1, 'must_have', ['Rust']),
        more(2, 'must_have', []),
        more(3, 'nice_to_have', ['Backend engineer']),
        more(4, 'nice_to_have', ['production']),
        more(5, 'nice_to_have', []),
        sqlRequirement,
      ];
      repository.seedJob({ slug: 'backend', cvMode: 'optional', requirements: { version: 1, list } });

      await submitCv({ text: cvWithGo, status: 'readable' });

      expect(repository.requirementResults).toMatchObject([{ mustHavesMatched: 1, niceToHavesMatched: 2 }]);
    });

    it('stores "not checked" for a keyword-less Requirement and never marks it missed', async () => {
      const sentenceOnly: Requirement = { id: sqlId, text: 'Knows Postgres', tier: 'must_have', keywords: [] };
      repository.seedJob({ slug: 'backend', cvMode: 'optional', requirements: { version: 1, list: [sentenceOnly] } });

      await expect(submitCv({ text: cvWithGo, status: 'readable' })).resolves.toEqual({ received: true });

      expect(repository.requirementResults).toEqual([
        {
          version: 1,
          results: { [sqlId]: { matched: null, terms: [] } },
          missedMustHave: false,
          mustHavesMatched: 0,
          niceToHavesMatched: 0,
        },
      ]);
    });

    it('stores a result for an empty current version, so the Application counts as checked', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional', requirements: { version: 2, list: [] } });

      await submitCv({ text: cvWithGo, status: 'readable' });

      expect(repository.requirementResults).toEqual([
        { version: 2, results: {}, missedMustHave: false, mustHavesMatched: 0, niceToHavesMatched: 0 },
      ]);
    });

    it('returns no Requirements, results or marker from the public job payload', async () => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'optional',
        requirements: { version: 1, list: [goRequirement] },
      });
      await submitCv({ text: cvWithGo, status: 'readable' });

      const body = JSON.stringify(await service.getPublicJob('acme', 'backend'));

      expect(body).not.toMatch(/requirement|mustHave|niceToHave|keywords|results/i);
      expect(body).not.toContain(goRequirement.text);
    });

    it('stores nothing for a job that never had Requirements, and the submit still succeeds', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await expect(submitCv({ text: cvWithGo, status: 'readable' })).resolves.toEqual({ received: true });

      expect(repository.applications).toHaveLength(1);
      expect(repository.requirementResults).toEqual([]);
    });

    it.each([
      ['unreadable', { text: 'scan', status: 'unreadable' as const }],
      ['failed', { text: '', status: 'failed' as const }],
      ['missing text (the browser could not read it)', undefined],
    ])('stores nothing for a %s CV, and the submit still succeeds', async (_name, cvText) => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'optional',
        requirements: { version: 1, list: [goRequirement] },
      });

      await expect(submitCv(cvText)).resolves.toEqual({ received: true });

      expect(repository.applications).toHaveLength(1);
      expect(repository.requirementResults).toEqual([]);
    });

    it('stores nothing when the Application has no CV', async () => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'off',
        requirements: { version: 1, list: [goRequirement] },
      });

      await expect(service.submit('acme', 'backend', applicant())).resolves.toEqual({ received: true });

      expect(repository.requirementResults).toEqual([]);
    });

    it('stores nothing when the submit is refused', async () => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'optional',
        requirements: { version: 1, list: [goRequirement] },
      });
      const fileId = await uploadCv(samplePdf());
      const body = applicant({ cvFileId: fileId, cvText: { text: cvWithGo, status: 'readable' } });
      await service.submit('acme', 'backend', body);
      repository.requirementResults.length = 0;

      await expect(service.submit('acme', 'backend', body)).rejects.toBeInstanceOf(ConflictException);

      expect(repository.requirementResults).toEqual([]);
    });
  });

  // Embedding match (Layer 3): a pending or not-scored row is written in the submit transaction, and
  // the pending one is scored after the commit, before the answer. The scoring service is the real
  // one; what it makes of a CV is covered by embedding-match/embedding-match.service.spec.ts.
  describe('Embedding match scoring', () => {
    const postgresId = '6f1b7f0e-3c53-4d6e-9a53-0c7e2f6a1b01';
    const postgres: Requirement = { id: postgresId, text: 'Experience with PostgreSQL', tier: 'must_have', keywords: [] };
    const cv =
      'Database engineer. Ran production Postgres clusters for several years, tuning queries and leading a small team of engineers.';
    const readable = { text: cv, status: 'readable' as const };
    const embedderFailed = {
      status: 'not_scored',
      reason: 'embedder_failed',
      requirementsVersion: 2,
      applicationId: 'application-1',
    };

    beforeEach(() => {
      // The log lines of the failures below are not part of the test output.
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    function seedWithRequirements(version = 2) {
      return repository.seedJob({ slug: 'backend', cvMode: 'optional', requirements: { version, list: [postgres] } });
    }

    async function submitCv(cvText?: SubmitApplicationDto['cvText']) {
      const fileId = await uploadCv(samplePdf());
      return service.submit('acme', 'backend', applicant({ cvFileId: fileId, ...(cvText ? { cvText } : {}) }));
    }

    it('has scored a readable CV by the time the submit is answered', async () => {
      const job = seedWithRequirements(2);

      await expect(submitCv(readable)).resolves.toEqual({ received: true });

      expect(repository.matchScores).toEqual([
        {
          status: 'scored',
          model: 'fake-model',
          scores: { [postgresId]: 1 },
          overall: 1,
          chunkerVersion: CHUNKER_VERSION,
          companyId: job.company.id,
          jobId: job.job.id,
          applicationId: 'application-1',
          requirementsVersion: 2,
        },
      ]);
    });

    it.each([
      ['unreadable', { text: 'scan', status: 'unreadable' as const }],
      ['failed', { text: '', status: 'failed' as const }],
      ['missing text (the browser could not read it)', undefined],
    ])('writes a not-scored row at once for a %s CV, and embeds nothing', async (_name, cvText) => {
      seedWithRequirements(2);

      await expect(submitCv(cvText)).resolves.toEqual({ received: true });

      expect(repository.matchScores).toEqual([
        { status: 'not_scored', reason: 'cv_unreadable', requirementsVersion: 2, applicationId: 'application-1' },
      ]);
      expect(embedder.calls).toEqual([]);
    });

    it('writes no row and embeds nothing when the Application has no CV', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'off', requirements: { version: 1, list: [postgres] } });

      await expect(service.submit('acme', 'backend', applicant())).resolves.toEqual({ received: true });

      expect(repository.matchScores).toEqual([]);
      expect(embedder.calls).toEqual([]);
    });

    it('writes no row and embeds nothing for a Job with no Requirements to score against', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      await submitCv(readable);

      expect(repository.matchScores).toEqual([]);
      expect(embedder.calls).toEqual([]);
    });

    it('writes no row for a Job whose current version has an empty list', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional', requirements: { version: 3, list: [] } });

      await submitCv(readable);

      expect(repository.matchScores).toEqual([]);
      expect(embedder.calls).toEqual([]);
    });

    it.each([
      ['readable', readable],
      ['unreadable', { text: 'scan', status: 'unreadable' as const }],
    ])('writes no row for a %s CV while Layer 3 is off', async (_name, cvText) => {
      seedWithRequirements();
      service = serviceWith(null);

      await expect(submitCv(cvText)).resolves.toEqual({ received: true });

      expect(repository.applications).toHaveLength(1);
      expect(repository.matchScores).toEqual([]);
    });

    it.each([
      ['fails', () => (embedder.down = true)],
      ['is paused at its daily limit', () => (embedder.pausedUntil = new Date('2099-01-01T00:00:00Z'))],
    ])('answers the same and ends as not scored when the embedder %s', async (_name, breakIt) => {
      seedWithRequirements(2);
      breakIt();

      await expect(submitCv(readable)).resolves.toEqual({ received: true });

      expect(repository.applications).toHaveLength(1);
      expect(repository.matchScores).toMatchObject([embedderFailed]);
    });

    it.each(['findCvText', 'saveRequirementVectors', 'deleteOutdatedRequirementVectors', 'saveScore'] as const)(
      'answers the same, logs it and ends as not scored when the database fails in %s',
      async (call) => {
        seedWithRequirements(2);
        const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        scores.failing.add(call);

        await expect(submitCv(readable)).resolves.toEqual({ received: true });

        expect(repository.applications).toHaveLength(1);
        expect(repository.matchScores).toMatchObject([embedderFailed]);
        expect(error.mock.calls).toEqual([
          ['Scoring failed for application application-1: the database dropped the connection'],
        ]);
      },
    );

    it('answers the same when even the failure cannot be written, and leaves the row pending', async () => {
      seedWithRequirements(2);
      const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      scores.failing.add('saveScore').add('failPendingScore');

      await expect(submitCv(readable)).resolves.toEqual({ received: true });

      expect(repository.matchScores).toMatchObject([{ status: 'pending', applicationId: 'application-1' }]);
      expect(error).toHaveBeenCalledTimes(2);
    });

    describe('in time', () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        // The real one runs on a timer of Node's own, which fake timers don't move.
        vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
          const controller = new AbortController();
          setTimeout(() => controller.abort(), ms);
          return controller.signal;
        });
      });

      /** Submits a readable CV and lets `ms` pass. Null while the Applicant is still waiting. */
      async function answerWithin(ms: number): Promise<unknown> {
        let answer: unknown = null;
        void submitCv(readable).then(
          (value) => (answer = value),
          (error: unknown) => (answer = error),
        );
        await vi.advanceTimersByTimeAsync(ms);
        return answer;
      }

      it('waits for an embedder that needs 4 seconds in all, and scores', async () => {
        seedWithRequirements(2);
        embedder.takesMs = 2_000;

        expect(await answerWithin(3_900)).toBeNull();
        await vi.advanceTimersByTimeAsync(200);

        expect(repository.matchScores).toMatchObject([{ status: 'scored' }]);
      });

      it('gives all embedder calls 5 seconds together, not each: two of 3 seconds end as not scored', async () => {
        seedWithRequirements(2);
        embedder.takesMs = 3_000;

        expect(await answerWithin(5_000)).toEqual({ received: true });

        expect(embedder.calls).toEqual(['query', 'document']);
        expect(repository.matchScores).toMatchObject([embedderFailed]);
      });

      it('answers after 5 seconds when the database is what is slow, and still ends the row later', async () => {
        seedWithRequirements(2);
        scores.cvTextTakesMs = 8_000;

        expect(await answerWithin(5_000)).toEqual({ received: true });
        expect(repository.matchScores).toMatchObject([{ status: 'pending' }]);

        await vi.advanceTimersByTimeAsync(3_000);
        expect(repository.matchScores).toMatchObject([embedderFailed]);
      });

      it('leaves alone what a Re-check scored while a submit was still stuck', async () => {
        seedWithRequirements(2);
        scores.cvTextTakesMs = 8_000;
        await answerWithin(5_000);
        const rechecked = { ...repository.matchScores[0]!, status: 'scored' } as StoredMatchScore;
        repository.matchScores[0] = rechecked;

        await vi.advanceTimersByTimeAsync(3_000);

        expect(repository.matchScores).toEqual([rechecked]);
      });

      it('leaves no timer running after a quick score', async () => {
        seedWithRequirements(2);
        vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => new AbortController().signal);

        expect(await answerWithin(0)).toEqual({ received: true });

        expect(vi.getTimerCount()).toBe(0);
      });
    });

    it('embeds nothing when the submit is refused or a duplicate', async () => {
      seedWithRequirements();
      const fileId = await uploadCv(samplePdf());
      const body = applicant({ cvFileId: fileId, cvText: readable });
      repository.raceOnFile = fileId;
      await expect(service.submit('acme', 'backend', body)).rejects.toBeInstanceOf(ConflictException);
      expect(embedder.calls).toEqual([]);

      repository.raceOnFile = null;
      await service.submit('acme', 'backend', body);
      embedder.calls.length = 0;
      const again = applicant({ cvFileId: await uploadCv(samplePdf()), cvText: readable });
      await expect(service.submit('acme', 'backend', again)).rejects.toBeInstanceOf(ConflictException);

      expect(repository.matchScores).toHaveLength(1);
      expect(embedder.calls).toEqual([]);
    });
  });

  describe('no CV text reaches the public routes', () => {
    it('carries neither the text nor the derived result in any public payload', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      const marker = 'Zyxwvut Marker Person writes about quokkas '.repeat(5);
      const fileId = await uploadCv(samplePdf());

      const payloads = [
        await service.submit('acme', 'backend', applicant({ cvFileId: fileId, cvText: { text: marker, status: 'readable' } })),
        await service.getPublicJob('acme', 'backend'),
        await service.listCompanyJobs('acme'),
        await service.getCompanyBranding('acme'),
      ];

      expect(repository.cvTexts).toHaveLength(1);
      for (const payload of payloads) {
        const json = JSON.stringify(payload);
        expect(json).not.toContain('Zyxwvut');
        expect(json).not.toMatch(/cvText|cv_text|extractor|"result"/i);
      }
    });
  });

  // Ratings are internal (spec: "never leave the signed-in API"). The public routes build their payloads
  // field by field, so this pins that no key anywhere in what they return mentions a Rating.
  describe('no Rating reaches the public routes', () => {
    /** Every object key in a payload, however deep. */
    const keysOf = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.flatMap(keysOf)
        : value !== null && typeof value === 'object'
          ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)])
          : [];

    it('carries no rating field in the apply page, the listing, the branding or the submit answer', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      const payloads = [
        await service.getPublicJob('acme', 'backend'),
        await service.listCompanyJobs('acme'),
        await service.getCompanyBranding('acme'),
        await service.submit('acme', 'backend', applicant()),
      ];

      for (const payload of payloads) {
        expect(keysOf(payload).filter((key) => /rating|criteri/i.test(key))).toEqual([]);
      }
    });
  });

  // Requirements are internal (spec: "Requirements and results invisible to applicants"). The public
  // routes build their payloads field by field, so this pins that no key anywhere in what they return
  // mentions a Requirement, its keywords or a match.
  describe('no Requirement reaches the public routes', () => {
    /** Every object key in a payload, however deep. */
    const keysOf = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.flatMap(keysOf)
        : value !== null && typeof value === 'object'
          ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)])
          : [];

    it('carries no requirement field in the apply page, the listing, the branding or the submit answer', async () => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'optional',
        requirements: {
          version: 1,
          list: [
            { id: '6f1b7f0e-3c53-4d6e-9a53-0c7e2f6a1a01', text: 'Writes Go', tier: 'must_have', keywords: ['Go'] },
          ],
        },
      });
      const cvFileId = await uploadCv(samplePdf());
      const cvText = { text: 'Writes services in Go. '.repeat(10), status: 'readable' as const };

      const payloads = [
        await service.submit('acme', 'backend', applicant({ cvFileId, cvText })),
        await service.getPublicJob('acme', 'backend'),
        await service.listCompanyJobs('acme'),
        await service.getCompanyBranding('acme'),
      ];

      // There was a result with its counts to leak.
      expect(repository.requirementResults).toMatchObject([{ mustHavesMatched: 1, niceToHavesMatched: 0 }]);
      for (const payload of payloads) {
        expect(keysOf(payload).filter((key) => /requirement|keyword|mustHave|niceToHave/i.test(key))).toEqual([]);
      }
    });
  });

  // The embedding match (Layer 3) is members-only too: no score, band or state, and nothing read from a
  // CV, leaves by a public route (ticket 08, glossary: CV text).
  describe('no embedding-match score reaches the public routes', () => {
    const keysOf = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.flatMap(keysOf)
        : value !== null && typeof value === 'object'
          ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)])
          : [];

    it('carries no score, band, state or embedding field in the apply page, the listing, the branding or the submit answer', async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });

      const payloads = [
        await service.getPublicJob('acme', 'backend'),
        await service.listCompanyJobs('acme'),
        await service.getCompanyBranding('acme'),
        await service.submit('acme', 'backend', applicant()),
      ];

      for (const payload of payloads) {
        expect(keysOf(payload).filter((key) => /score|band|rank|matchState|embedding|vector|chunk|cvText/i.test(key))).toEqual([]);
      }
    });
  });

  // The public listing at /{companySlug}: a company's branding and only its open jobs, projected to
  // the fields applicants may see. The repository query is checked against the real database by hand.
  describe('listCompanyJobs', () => {
    it("returns the company's branding and only its open jobs, as public fields", async () => {
      repository.seedJob({ slug: 'backend', cvMode: 'optional' });
      repository.seedJob({ slug: 'design', cvMode: 'optional' });
      repository.seedJob({ slug: 'old-role', cvMode: 'optional', open: false });

      const listing = await service.listCompanyJobs('acme');

      expect(listing.company).toEqual({ name: 'Acme', slug: 'acme', logoUrl: null, brandColor: null });
      expect(listing.jobs.map((job) => job.slug).sort()).toEqual(['backend', 'design']);
      // Only the public projection leaves the API: no id, status or timestamps.
      for (const job of listing.jobs) {
        expect(Object.keys(job).sort()).toEqual(['description', 'slug', 'title']);
      }
    });

    it('returns an empty list for a real company with no open jobs', async () => {
      repository.seedJob({ slug: 'old-role', cvMode: 'optional', open: false });

      await expect(service.listCompanyJobs('acme')).resolves.toMatchObject({ jobs: [] });
    });

    it('is a 404 for a company that does not exist', async () => {
      await expect(service.listCompanyJobs('nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getCompanyBranding', () => {
    it("returns only the company's branding, no jobs", async () => {
      repository.seedJob({
        slug: 'backend',
        cvMode: 'optional',
        logoUrl: 'https://cdn.example/acme.png',
        brandColor: '#3366ff',
      });

      const branding = await service.getCompanyBranding('acme');

      expect(branding).toEqual({
        name: 'Acme',
        slug: 'acme',
        logoUrl: 'https://cdn.example/acme.png',
        brandColor: '#3366ff',
      });
      // Branding only: the projection carries no jobs and no internal fields.
      expect(Object.keys(branding).sort()).toEqual(['brandColor', 'logoUrl', 'name', 'slug']);
    });

    it('is a 404 for a company that does not exist', async () => {
      await expect(service.getCompanyBranding('nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
