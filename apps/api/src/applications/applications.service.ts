import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  APPLICATION_LIMIT,
  CV_CONTENT_TYPES,
  CV_DOCX_TYPE,
  CV_EXTRACTOR_VERSION,
  CV_MAX_SIZE_BYTES,
  JOB_FULL_CODE,
  JOB_FULL_MESSAGE,
  allowedContentTypes,
  extractContactSuggestions,
  normalizeCvText,
  resolveCvTextStatus,
  checkAttachmentFile,
  checkCvFile,
  fileFormatPhrase,
  checkRequirements,
  evaluateScreeningRules,
  isMediaContentType,
  matchAllowedType,
  parseAnswers,
  publicBrandingSchema,
  publicCompanyJobsSchema,
  toPublicFields,
  type Answers,
  type FieldError,
  type ScreeningFlag,
} from '@repo/shared';
import type { ScoreTarget } from '../embedding-match/embedding-match.js';
import { EmbeddingMatchService } from '../embedding-match/embedding-match.service.js';
import { SNIFF_BYTES, sniffFileType } from '../storage/file-sniff.js';
import { StorageService } from '../storage/storage.service.js';
import {
  lastApplicationStaleBefore,
  type FileToAttach,
  type FileToVerify,
  type NewCvText,
  type NewMatchScore,
  type NewRequirementResult,
  type OpenJob,
} from './application.js';
import { ApplicationsRepository } from './applications.repository.js';
import type { CreateUploadDto } from './dto/create-upload.dto.js';
import type { SubmitApplicationDto } from './dto/submit-application.dto.js';

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly applications: ApplicationsRepository,
    private readonly storage: StorageService,
    private readonly embeddingMatch: EmbeddingMatchService,
  ) {}

  /**
   * The company's branding and its open jobs, for the public listing at
   * /{companySlug}. A company that doesn't exist is a 404 (same as a missing
   * job on the apply page); a company with no open jobs is a 200 with an empty
   * list, so the page can say "no openings". Parsing through the shared schema
   * is the public projection: only the listed fields leave the API.
   */
  async listCompanyJobs(companySlug: string) {
    const found = await this.applications.listCompanyOpenJobs(companySlug);
    if (!found) {
      throw new NotFoundException();
    }
    return publicCompanyJobsSchema.parse(found);
  }

  /**
   * A company's branding for the public layout: a 404 when the company doesn't
   * exist (like the listing). Parsing through the shared schema is the public
   * projection — only the branding fields leave the API.
   */
  async getCompanyBranding(companySlug: string) {
    const found = await this.applications.findCompanyBranding(companySlug);
    if (!found) {
      throw new NotFoundException();
    }
    return publicBrandingSchema.parse(found);
  }

  async getPublicJob(companySlug: string, jobSlug: string) {
    const found = await this.applications.findOpenJob(companySlug, jobSlug);
    if (!found) {
      throw new NotFoundException();
    }
    return {
      company: {
        name: found.company.name,
        slug: found.company.slug,
        logoUrl: found.company.logoUrl,
        brandColor: found.company.brandColor,
      },
      job: { title: found.job.title, description: found.job.description },
      cvMode: found.form.cvMode,
      fields: toPublicFields(found.form.fields),
      /** The Job holds as many Applications as it accepts, so its page shows no form. */
      full: await this.isFull(found),
    };
  }

  /**
   * Whether the Job is full: worked out each time, never stored, so a higher limit opens it again by
   * itself. Nothing locks the count, so submits don't wait for each other, and a few that arrive
   * together can take the Job slightly over the limit.
   */
  private async isFull({ company, job }: OpenJob): Promise<boolean> {
    const held = await this.applications.countApplicationsUpTo(company.id, job.id, APPLICATION_LIMIT);
    return held >= APPLICATION_LIMIT;
  }

  /** `isFull` once an Application is saved. Never throws: the applicant must not see an error, and send again. */
  private async isFullNow(found: OpenJob): Promise<boolean> {
    try {
      return await this.isFull(found);
    } catch (error) {
      // The page keeps its form until the next applicant is refused, which refreshes it too.
      this.logger.error(`Could not check whether job ${found.job.id} is full: ${messageOf(error)}`);
      return false;
    }
  }

  /**
   * Starts an upload: checks the declared file against the open job's published form, records a
   * pending `files` row and returns a presigned PUT for exactly that file. The browser later sends
   * the returned file id with the submit. Nothing here is cached or shared between visitors.
   */
  async createUpload(companySlug: string, jobSlug: string, dto: CreateUploadDto) {
    const found = await this.applications.findOpenJob(companySlug, jobSlug);
    if (!found) {
      throw new NotFoundException();
    }
    if (await this.isFull(found)) {
      throw jobFull();
    }

    // What to pin on the presigned URL and record on the row, and, for video and audio, the length
    // the browser read from the file. Both are decided by the form version, not taken as sent.
    let contentType = dto.contentType;
    let durationSeconds: number | null = null;

    if (dto.purpose === 'cv') {
      if (found.form.cvMode === 'off') {
        throw fieldErrors([
          { path: 'purpose', message: "This job doesn't ask for a CV." },
        ]);
      }
      const problem = checkCvFile(dto);
      if (problem) {
        throw fieldErrors([problem]);
      }
    } else {
      // The question's own limits decide, from the form version applicants are looking at.
      const question = found.form.fields.find((field) => field.key === dto.fieldKey);
      if (question?.type !== 'file') {
        throw fieldErrors([
          {
            path: 'fieldKey',
            message: 'This question is no longer on the form. Reload the page and try again.',
          },
        ]);
      }
      const problem = checkAttachmentFile(question.config, dto);
      if (problem) {
        throw fieldErrors([problem]);
      }
      // The check passed, so the declared type stands for one of the question's types. Use that one
      // (`audio/x-m4a` is `audio/mp4`; a WebM declared as video is audio in an audio question).
      contentType =
        matchAllowedType(allowedContentTypes(question.config.kinds), dto.contentType) ?? dto.contentType;
      // The server does not re-measure the length; it keeps what the browser declared, which the
      // check above required and compared with the limit. A document has no length.
      if (isMediaContentType(contentType)) durationSeconds = dto.durationSeconds ?? null;
    }

    const fileId = randomUUID();
    const target = { companyId: found.company.id, jobId: found.job.id, fileId };
    const { key, url } = await this.storage.createUpload(target, {
      contentType,
      sizeBytes: dto.sizeBytes,
    });
    await this.applications.createPendingFile({
      id: fileId,
      companyId: found.company.id,
      jobId: found.job.id,
      purpose: dto.purpose,
      fieldKey: dto.purpose === 'answer' ? dto.fieldKey : null,
      storageKey: key,
      originalName: dto.originalName,
      mimeType: contentType,
      sizeBytes: dto.sizeBytes,
      durationSeconds,
    });
    return { fileId, url, contentType };
  }

  /**
   * Saves an Application. `full` is only in the answer when the Job is full now, and tells the web app
   * to refresh the Job's cached page.
   */
  async submit(
    companySlug: string,
    jobSlug: string,
    dto: SubmitApplicationDto,
  ): Promise<{ received: true; full?: true }> {
    if (dto.website) {
      // A bot filled in the hidden field. Answer as if it worked, and save nothing.
      return { received: true };
    }

    const found = await this.applications.findOpenJob(companySlug, jobSlug);
    if (!found) {
      throw new NotFoundException();
    }
    if (await this.isFull(found)) {
      throw jobFull();
    }

    const parsed = parseAnswers(found.form.fields, dto.answers);
    // A copy: the CV checks below push onto it, and the parser's own array must stay as it was.
    const errors: FieldError[] = parsed.ok ? [] : [...parsed.errors];
    // The form version says whether a CV is asked for; the id's validity is checked when attaching.
    const { cvMode } = found.form;
    if (cvMode === 'off' && dto.cvFileId) {
      errors.push({ path: 'cvFileId', message: "This job doesn't ask for a CV." });
    } else if (cvMode === 'required' && !dto.cvFileId) {
      errors.push({ path: 'cvFileId', message: 'Upload your CV to apply.' });
    }
    if (!parsed.ok || errors.length > 0) {
      throw new BadRequestException({ message: 'Some answers need attention.', errors });
    }

    // The cheap checks passed; now look at the uploaded objects themselves, before the transaction.
    const wanted = wantedFiles(found, dto, parsed.answers);
    const files = await this.verifyFiles(found, wanted);

    // A reject moves the Application to Rejected; a flag only marks it. The day is taken in UTC: the
    // server does not know the applicant's time zone.
    // Docs: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal/Now/plainDateISO
    const fired = evaluateScreeningRules(
      found.screeningRules,
      found.form.fields,
      parsed.answers,
      Temporal.Now.plainDateISO('UTC'),
    );
    const rejections = fired.filter((rule) => rule.outcome === 'reject');
    const flags: ScreeningFlag[] = fired
      .filter((rule) => rule.outcome === 'flag')
      .map(({ ruleId, questionKey, questionLabel, reason }) => ({ ruleId, questionKey, questionLabel, reason }));
    const rejected = rejections.length > 0;
    const source = dto.source ?? null;
    // `auto_rejected` carries the reject rules only and `flagged` the flag rules only, so each event
    // says what its outcome did. When both fire, the flags are still stored and recorded.
    const placedIn = rejected ? found.rejectedStageId : found.firstStageId;

    const cvText = this.buildCvText(found, files, dto);
    const matchScore = this.initialMatchScore(found, cvText);
    const result = await this.applications.submit({
      companyId: found.company.id,
      jobId: found.job.id,
      formVersionId: found.form.id,
      stageId: placedIn,
      status: rejected ? 'rejected' : 'active',
      screeningRejected: rejected,
      candidate: { email: dto.email, name: dto.name.trim(), phone: dto.phone.trim() },
      answers: parsed.answers,
      flags,
      files,
      cvText,
      requirementResult: this.checkRequirements(found, cvText),
      matchScore,
      refreshLastApplicationAt:
        found.lastApplicationAt === null ||
        found.lastApplicationAt < lastApplicationStaleBefore(new Date()),
      source,
      events: [
        { type: 'applied', fromStageId: null, toStageId: found.firstStageId, data: { source } },
        ...(rejected
          ? [
              {
                type: 'auto_rejected' as const,
                fromStageId: found.firstStageId,
                toStageId: found.rejectedStageId,
                data: { rules: rejections },
              },
            ]
          : []),
        ...(flags.length > 0
          ? [{ type: 'flagged' as const, fromStageId: null, toStageId: placedIn, data: { rules: flags } }]
          : []),
      ],
    });

    if (result === 'duplicate') {
      throw new ConflictException("You've already applied for this job.");
    }
    if (result.status === 'file_conflict') {
      throw fileConflict(wanted.find((file) => file.id === result.fileId));
    }

    // After the commit: a slow or failed embedder must not hold or undo the save. Before the answer:
    // the API only gets CPU while it handles a request (ADR-0010). A pending row means a score is
    // owed; an unreadable CV was already written as not scored and needs none.
    if (result.status === 'created' && matchScore?.status === 'pending') {
      await this.scoreInTime({
        companyId: found.company.id,
        jobId: found.job.id,
        applicationId: result.applicationId,
      });
    }
    // Counted after the commit: of two applicants who send together, the later one sees both.
    return (await this.isFullNow(found)) ? { received: true, full: true } : { received: true };
  }

  /**
   * Scores the new Application, and waits for it no longer than `SCORING_LIMIT_MS`. Never throws:
   * the Application is saved, and the applicant must not see an error for a side feature.
   *
   * The embedder is cut off a little earlier, which leaves time to write "not scored" before the
   * answer. Nothing cuts off a database call, so with a slow database the answer goes out first and
   * the scoring ends by itself afterwards, if the API still gets CPU. If not, the row stays
   * `pending`, and a Re-check takes it after `PENDING_STALE_MINUTES`.
   */
  private async scoreInTime(target: ScoreTarget): Promise<void> {
    const scoring = this.scoreOrFail(target, AbortSignal.timeout(EMBEDDER_LIMIT_MS));
    if (!(await settlesWithin(scoring, SCORING_LIMIT_MS))) {
      this.logger.warn(
        `Scoring application ${target.applicationId} took over ${SCORING_LIMIT_MS} ms: answered without waiting for it`,
      );
    }
  }

  /**
   * Ends the Application's `pending` row with a score or, whatever went wrong, as "not scored". That
   * second write is conditional (`failPending`), so one that comes late leaves a Re-check's score alone.
   */
  private async scoreOrFail(target: ScoreTarget, signal: AbortSignal): Promise<void> {
    try {
      const { outcome } = await this.embeddingMatch.score(target, { signal, keepRowOnEmbedderFailure: true });
      if (outcome !== 'embedder_failed') return;
    } catch (error) {
      this.logger.error(`Scoring failed for application ${target.applicationId}: ${messageOf(error)}`);
    }
    try {
      await this.embeddingMatch.failPending(target);
    } catch (error) {
      this.logger.error(
        `Could not mark application ${target.applicationId} as not scored: ${messageOf(error)}`,
      );
    }
  }

  /**
   * The Layer 3 score row to write with the Application (spec "Database"): none when Layer 3 is off,
   * when the Job has no Requirements to score against (checked before the CV, like
   * `EmbeddingMatchService.score`), or when there is no CV; `not_scored` at once for a CV that is not
   * `readable`; otherwise `pending`, scored after the commit.
   */
  private initialMatchScore(found: OpenJob, cvText: NewCvText | null): NewMatchScore | null {
    if (!this.embeddingMatch.enabled) return null;
    if (!found.requirements || found.requirements.list.length === 0 || !cvText) return null;
    const requirementsVersion = found.requirements.version;
    return cvText.status === 'readable'
      ? { status: 'pending', requirementsVersion }
      : { status: 'not_scored', reason: 'cv_unreadable', requirementsVersion };
  }

  /**
   * The Requirement result to save with the Application, or null when there is nothing to check:
   * the job has no Requirements version, or the CV text is not `readable` (none, `unreadable` or
   * `failed`). Pure, so it cannot fail a submit. A version with an empty list still gets a row, so
   * the Application counts as checked against that version.
   */
  private checkRequirements(found: OpenJob, cvText: NewCvText | null): NewRequirementResult | null {
    if (!found.requirements || cvText?.status !== 'readable') return null;
    const { version, list } = found.requirements;
    return { version, ...checkRequirements(list, cvText.text) };
  }

  /**
   * The CV text row to save with the Application (ADR-0006), or null when it has no CV. A CV
   * form that is `off` never reaches here with a CV (refused above), so "has a CV" is enough.
   * No `cvText` sent means the browser could not read the CV: a `failed` row with empty text, so
   * "not read" differs from "no CV". The DTO's schema already cut the text and resolved the status;
   * both are resolved again here so the stored row never depends on that. The result is always
   * the shared extractor's output for the stored text and this Application's own form version.
   */
  private buildCvText(found: OpenJob, files: FileToAttach[], dto: SubmitApplicationDto): NewCvText | null {
    const cv = files.find((file) => file.purpose === 'cv');
    if (!cv) return null;
    const sent = dto.cvText ?? { text: '', status: 'failed' as const };
    const text = normalizeCvText(sent.text);
    return {
      fileId: cv.id,
      status: resolveCvTextStatus(text, sent.status),
      text,
      result: extractContactSuggestions(text, found.form.fields),
      extractorVersion: CV_EXTRACTOR_VERSION,
    };
  }

  /**
   * Checks every file the submit refers to against the bucket, before the Application exists, and
   * returns them ready to attach with the type found in their bytes.
   *
   * A file that isn't a candidate at all (unknown id, another job's, already attached) is a
   * conflict, as when the attach itself refuses it. A file that is, but whose object is missing,
   * the wrong size or the wrong kind of file, is deleted from the bucket and its row removed, and
   * the applicant gets a 400 field error. Only failures of these checks delete anything: a
   * duplicate Application or invalid answers never reach here, so those files stay pending.
   */
  private async verifyFiles(found: OpenJob, wanted: WantedFile[]): Promise<FileToAttach[]> {
    if (wanted.length === 0) return [];
    const rows = await this.applications.findFilesToVerify(
      found.company.id,
      found.job.id,
      wanted.map((file) => file.id),
    );

    // Every row is matched before the bucket is asked anything, so a conflict costs no reads.
    const matched = wanted.map((file) => {
      // The row must have been uploaded for exactly this slot: the CV, or this very question. This is
      // what stops a file uploaded for one question (or as the CV) being used as another's answer.
      const row = rows.find(
        (candidate) =>
          candidate.id === file.id &&
          candidate.purpose === file.purpose &&
          candidate.fieldKey === file.fieldKey,
      );
      if (!row) throw fileConflict(file);
      return { file, row };
    });

    // One limit for every read of this submit, the first looks and the whole reads below, so a slow
    // bucket can't hold it for longer the more there is to read. Running out throws, like any failed read.
    const readsLimit = AbortSignal.timeout(FILE_READS_LIMIT_MS);

    // All files at once. `Promise.all` answers in the order asked, whichever read finishes first,
    // so the errors keep the order of `wanted`. Nothing is deleted until every check has answered:
    // if the bucket fails for one file, all of them stay pending.
    const looked = await Promise.all(
      matched.map(async (entry) => ({
        ...entry,
        look: await this.checkObject(entry.row, entry.file, SNIFF_BYTES, readsLimit),
      })),
    );

    // The few zips that may still be a DOCX are read whole, one after the other: side by side they
    // would all be in memory together.
    const checked: Array<{ file: WantedFile; row: FileToVerify; outcome: FileOutcome }> = [];
    for (const { file, row, look } of looked) {
      const outcome = mayBeDocxFurtherOn(look, file, row)
        ? await this.checkObject(row, file, row.sizeBytes, readsLimit)
        : look;
      checked.push({ file, row, outcome });
    }

    const verified: FileToAttach[] = [];
    const errors: FieldError[] = [];
    const refused: FileToVerify[] = [];
    for (const { file, row, outcome } of checked) {
      if ('mimeType' in outcome) {
        verified.push({
          id: file.id,
          purpose: file.purpose,
          fieldKey: file.fieldKey,
          mimeType: outcome.mimeType,
        });
        continue;
      }
      refused.push(row);
      errors.push({ path: pathOf(file), message: outcome.message });
    }
    await Promise.all(refused.map((row) => this.discard(found, row)));

    if (errors.length > 0) {
      throw new BadRequestException({ message: 'Some answers need attention.', errors });
    }
    return verified;
  }

  /**
   * Looks at the object the browser PUT: it must exist, have exactly the declared size (which the
   * presigned URL already pinned, so a difference means a truncated or swapped object), and its
   * first `length` bytes must be one of the allowed formats. Returns the sniffed type or a message.
   */
  private async checkObject(
    row: FileToVerify,
    wanted: WantedFile,
    length: number,
    limit: AbortSignal,
  ): Promise<FileOutcome> {
    // One ranged read gives both the object's size and the bytes to sniff.
    const read = await this.storage.readLeadingBytes(row.storageKey, length, limit);
    if (!read || read.sizeBytes !== row.sizeBytes) {
      return {
        message:
          wanted.purpose === 'cv'
            ? UPLOAD_INCOMPLETE_CV
            : UPLOAD_INCOMPLETE_ATTACHMENT,
      };
    }
    // `file-type` answers `video/webm` for any WebM and `audio/x-m4a` for an M4A, so the allowed
    // type it stands for is what gets stored (`matchAllowedType`).
    const sniffed = await sniffFileType(read.bytes);
    const mimeType = sniffed === null ? null : matchAllowedType(wanted.allowedTypes, sniffed);
    if (mimeType === null) {
      return {
        message:
          wanted.purpose === 'cv'
            ? NOT_THE_CLAIMED_TYPE_CV
            : `That file isn't really the kind it claims to be. Upload ${wanted.formats}.`,
        found: sniffed,
      };
    }
    return { mimeType };
  }

  /**
   * Deletes a refused file's object, then its row. The object goes first: a row left behind points
   * at the object and a future cleanup job (docs/db-schema.md, §9) can find it by status, whereas an
   * object whose row was deleted first would be invisible to it. If the bucket can't delete, the row
   * stays and the failure is logged; the applicant is told about the file either way.
   */
  private async discard(found: OpenJob, row: FileToVerify): Promise<void> {
    try {
      await this.storage.deleteObject(row.storageKey);
    } catch (error) {
      this.logger.warn(
        `Could not delete refused upload ${row.storageKey}: ${messageOf(error)}`,
      );
      return;
    }
    await this.applications.deletePendingFile(found.company.id, found.job.id, row.id);
  }
}

const UPLOAD_INCOMPLETE_CV = "Your CV didn't finish uploading. Upload it again.";
const UPLOAD_INCOMPLETE_ATTACHMENT = "Your file didn't finish uploading. Upload it again.";
const NOT_THE_CLAIMED_TYPE_CV =
  "That file isn't really a PDF or DOCX. Upload your CV as a PDF or DOCX file.";

/** How long all the bucket reads of one submit's file check may take together, in milliseconds. */
const FILE_READS_LIMIT_MS = 30_000;

/** How long an applicant waits for scoring in all, in milliseconds (ADR-0010). */
const SCORING_LIMIT_MS = 5_000;

/** When the embedder is cut off. The rest of the 5 seconds is for writing "not scored". */
const EMBEDDER_LIMIT_MS = 4_500;

/**
 * The biggest file read whole at submit to see whether a zip is a DOCX (`mayBeDocxFurtherOn`). Not
 * `maxFileSizeMb('document')`: forms published when that was 20 MB still take documents of that size.
 */
const WHOLE_DOCX_READ_MAX_BYTES = 20 * 1024 * 1024;

/** Waits for `work`, which must not reject, for at most `ms`. False when it was not done by then. */
async function settlesWithin(work: Promise<void>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  try {
    return await Promise.race([work.then(() => true), limit]);
  } finally {
    clearTimeout(timer);
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The allowed type a file turned out to be, or why it is refused and what its bytes looked like. */
type FileOutcome = { mimeType: string } | { message: string; found?: string | null };

/**
 * Whether a refused file could still be a DOCX: its first bytes are a plain zip, this slot takes a
 * DOCX, and there is more of it to read. `file-type` needs a DOCX's list of contents to know it,
 * and not every program writes that first (see `SNIFF_BYTES`).
 *
 * The whole file goes into memory, so it must be within the slot's own limit and within
 * `WHOLE_DOCX_READ_MAX_BYTES`: an old form's question can take documents and video together, up to 100 MB.
 */
function mayBeDocxFurtherOn(look: FileOutcome, wanted: WantedFile, row: FileToVerify): boolean {
  return (
    'found' in look &&
    look.found === 'application/zip' &&
    wanted.allowedTypes.includes(CV_DOCX_TYPE) &&
    row.sizeBytes > SNIFF_BYTES &&
    row.sizeBytes <= Math.min(wanted.maxSizeBytes, WHOLE_DOCX_READ_MAX_BYTES)
  );
}

/**
 * A file a submit refers to, and what it must turn out to be. Built from the form version, so the
 * rules are the ones the applicant was shown: the CV's fixed ones, or the question's own.
 */
interface WantedFile extends Omit<FileToAttach, 'mimeType'> {
  /** The types the bytes may turn out to be. */
  allowedTypes: readonly string[];
  /** The same, for messages: "a PDF or DOCX file". */
  formats: string;
  /** The most a file for this slot may weigh. */
  maxSizeBytes: number;
}

/**
 * The files this submit refers to: the CV, and the answer of every file question. Only answers that
 * passed `parseAnswers()` are looked at, so each is a well-formed id; whether it is a usable file
 * is decided by `verifyFiles()` and the attach.
 */
function wantedFiles(found: OpenJob, dto: SubmitApplicationDto, answers: Answers): WantedFile[] {
  const wanted: WantedFile[] = [];
  if (dto.cvFileId) {
    wanted.push({
      id: dto.cvFileId,
      purpose: 'cv',
      fieldKey: null,
      allowedTypes: CV_CONTENT_TYPES,
      formats: 'a PDF or DOCX file',
      maxSizeBytes: CV_MAX_SIZE_BYTES,
    });
  }
  for (const field of found.form.fields) {
    const answer = answers[field.key];
    if (field.type === 'file' && typeof answer === 'string') {
      wanted.push({
        id: answer,
        purpose: 'answer',
        fieldKey: field.key,
        allowedTypes: allowedContentTypes(field.config.kinds),
        formats: fileFormatPhrase(field.config.kinds),
        maxSizeBytes: field.config.maxSizeMb * 1024 * 1024,
      });
    }
  }
  return wanted;
}

/** Where the applicant's form shows an error about this file: the CV's step, or the question's. */
function pathOf(file: Pick<WantedFile, 'fieldKey'>): string {
  return file.fieldKey ?? 'cvFileId';
}

/**
 * 409 for a file that can't be used at all; `errors` lets the apply form put it on the step the
 * file belongs to, as for 400s.
 */
function fileConflict(file: WantedFile | undefined): ConflictException {
  const message =
    file?.purpose === 'answer'
      ? "Your file couldn't be attached to this application. Upload it again and resubmit."
      : "Your CV couldn't be attached to this application. Upload it again and resubmit.";
  return new ConflictException({ message, errors: [{ path: file ? pathOf(file) : 'cvFileId', message }] });
}

/** 409 for a Job that holds as many Applications as it accepts. The web app recognises it by its `errorCode`. */
function jobFull(): ConflictException {
  return new ConflictException({ message: JOB_FULL_MESSAGE, errorCode: JOB_FULL_CODE });
}

/** 400 in the same `{ message, errors }` shape as validation failures (common/validation-errors.ts). */
function fieldErrors(errors: FieldError[]): BadRequestException {
  return new BadRequestException({ message: 'Some fields need attention.', errors });
}
