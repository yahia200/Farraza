'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  JOB_FULL_CODE,
  JOB_FULL_MESSAGE,
  createNoteSchema,
  createUploadSchema,
  moveApplicationSchema,
  saveRatingSchema,
  submitApplicationSchema,
  type CreateUploadInput,
  type FieldError,
  type MoveApplicationInput,
  type SaveRatingInput,
  type SubmitApplicationInput,
} from '@repo/shared';
import { CANDIDATES_ROUTE } from '@/components/dashboard/candidates/candidates-href';
import { GENERIC_FAILURE_MESSAGE, type ActionFailure } from '@/lib/action-failure';
import { apiFetch, applicationPath, failureFromResponse, readApiError, type ApiErrorBody } from '@/lib/api';
import { refreshFullJob } from '@/lib/public-jobs';

/**
 * The public apply form's Server Action, calling
 * POST /api/public/:companySlug/:jobSlug/applications (apps/api/src/applications).
 * Anyone can call it, so it validates again; the API also checks the answers
 * against the job's current form.
 */

export interface ApplyResult {
  ok?: boolean;
  /** Paths are "name", "email", "phone", or a question key. */
  fieldErrors?: FieldError[];
  formError?: string;
}

/** `utm_source` comes from the link, not the applicant: drop it rather than fail the application. */
function cleanSource(source: string | undefined): string | undefined {
  const trimmed = source?.trim();
  return trimmed && trimmed.length <= 100 ? trimmed : undefined;
}

/** Whether the API refused because the Job is full. */
function refusedAsFull(response: Response, body: ApiErrorBody): boolean {
  return response.status === 409 && body.errorCode === JOB_FULL_CODE;
}

/** Whether the API's answer to a saved Application says that the Job is full now. */
async function saysFull(response: Response): Promise<boolean> {
  try {
    const { full } = (await response.json()) as { full?: boolean };
    return full === true;
  } catch {
    // The Application is saved, so an answer that can't be read must not become a failure.
    return false;
  }
}

export async function submitApplication(
  companySlug: string,
  jobSlug: string,
  input: SubmitApplicationInput,
): Promise<ApplyResult> {
  const parsed = submitApplicationSchema.safeParse({ ...input, source: cleanSource(input.source) });
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    };
  }

  const response = await apiFetch(
    `/api/public/${encodeURIComponent(companySlug)}/${encodeURIComponent(jobSlug)}/applications`,
    { method: 'POST', body: JSON.stringify(parsed.data) },
  );
  if (response.ok) {
    if (await saysFull(response)) {
      refreshFullJob(companySlug, jobSlug);
    }
    return { ok: true };
  }

  const body = await readApiError(response);
  if (refusedAsFull(response, body)) {
    // Again, in case the reply to the last Application was lost.
    refreshFullJob(companySlug, jobSlug);
    return { formError: JOB_FULL_MESSAGE };
  }
  const message = Array.isArray(body.message) ? body.message.join(' ') : body.message;
  switch (response.status) {
    case 400:
      // { message, errors: [{ path, message }] } from the validation pipe or parseAnswers.
      return body.errors?.length ? { fieldErrors: body.errors } : { formError: message };
    case 404:
      return { formError: 'This job just stopped accepting applications.' };
    case 409:
      // "You've already applied for this job", or a CV that couldn't be attached (with `errors`).
      return body.errors?.length ? { fieldErrors: body.errors } : { formError: message };
    case 429: // ThrottlerGuard: 5 applications per 10 minutes per visitor.
      return { formError: 'Too many attempts. Wait a few minutes and try again.' };
    default:
      return { formError: GENERIC_FAILURE_MESSAGE };
  }
}

export interface CreateUploadResult {
  /** Where to PUT the file, and the id to send with the application. Valid for a few minutes. */
  upload?: { fileId: string; url: string; contentType: string };
  /** One message, shown as it is. */
  formError?: string;
  /** The refusal isn't about this file: every other upload would get it too. */
  refusesAll?: boolean;
}

/**
 * Starts an upload for the CV or for a file question's answer (`purpose`), calling
 * POST /api/public/:companySlug/:jobSlug/uploads
 * (apps/api/src/applications). The browser can't call the API, so the apply form
 * asks this action for a presigned URL, then PUTs the file straight to the bucket.
 * It is an action rather than part of the cached job (lib/public-jobs.ts) because
 * a presigned URL is bound to one object and must never be shared between visitors.
 */
export async function createUpload(
  companySlug: string,
  jobSlug: string,
  input: CreateUploadInput,
): Promise<CreateUploadResult> {
  const parsed = createUploadSchema.safeParse(input);
  if (!parsed.success) {
    return { formError: parsed.error.issues[0]?.message ?? 'Choose your file again.' };
  }

  const response = await apiFetch(
    `/api/public/${encodeURIComponent(companySlug)}/${encodeURIComponent(jobSlug)}/uploads`,
    { method: 'POST', body: JSON.stringify(parsed.data) },
  );
  if (response.ok) {
    return { upload: (await response.json()) as NonNullable<CreateUploadResult['upload']> };
  }

  const body = await readApiError(response);
  if (refusedAsFull(response, body)) {
    refreshFullJob(companySlug, jobSlug);
    return { formError: JOB_FULL_MESSAGE, refusesAll: true };
  }
  const message = Array.isArray(body.message) ? body.message.join(' ') : body.message;
  switch (response.status) {
    case 400: // The file broke the job's rules; the message says which.
      return { formError: body.errors?.[0]?.message ?? message };
    case 404:
      return { formError: 'This job just stopped accepting applications.', refusesAll: true };
    case 429: // ThrottlerGuard: 20 uploads per 10 minutes per visitor.
      return { formError: 'Too many uploads. Wait a few minutes and try again.', refusesAll: true };
    default:
      return { formError: GENERIC_FAILURE_MESSAGE };
  }
}

// --- Employee actions on an application (apps/api/src/pipeline) ---------------

/**
 * After a save: the Candidates layout and the sheet open on it are read again. Not for a `quiet` one,
 * from the sheet over the company overview: any `revalidatePath` renders the page the Member is on
 * again, layout included (`node_modules/next/dist/docs/app/api-reference/functions/revalidatePath.md`),
 * so it would read the whole overview. That sheet reads its candidate again by itself, and the Job's
 * pages when they are next shown (`RefreshOutdatedBoard`).
 */
function refreshAfterSave(quiet: boolean) {
  if (!quiet) revalidatePath(CANDIDATES_ROUTE, 'layout');
}


/**
 * Records that the signed-in Member has seen this application (POST .../applications/:id/seen), so it
 * leaves their New applications. Every role may. The candidate sheet sends it once it is on screen
 * (`MarkSeen`); over the overview `openApplication` (actions/overview.ts) does. Nothing on the page shows it, so it revalidates nothing, and a refusal is ignored:
 * the application just stays on the list, and the sheet's own read reports what is wrong.
 */
export async function markApplicationSeen(companySlug: string, jobSlug: string, applicationId: string): Promise<void> {
  await apiFetch(`${applicationPath(companySlug, jobSlug, applicationId)}/seen`, { method: 'POST' });
}

export type FileDownloadResult = ActionFailure<never> & { url?: string };

/**
 * Asks the API for a short-lived link to one of an application's files and returns it. `route` is
 * the API's path segment after the file id; `badRequest` is what a 400 means to the person: the
 * ids are checked by the API (ParseUUIDPipe, then the tenant lookup), and `view` also answers 400
 * for a type that can't be shown inline.
 */
async function mintFileLink(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
  fileId: string,
  route: 'download' | 'view',
  badRequest: string,
): Promise<FileDownloadResult> {
  const response = await apiFetch(
    `${applicationPath(companySlug, jobSlug, applicationId)}/files/${encodeURIComponent(fileId)}/${route}`,
  );
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, [], {
      400: () => ({ formError: badRequest }),
      404: () => ({ formError: 'That file is no longer available. Reload the page.' }),
    });
  }
  const { url } = (await response.json()) as { url: string; expiresInSeconds: number };
  return { url };
}

/**
 * Mints a link that downloads one of an application's files, calling
 * GET .../applications/:id/files/:fileId/download (apps/api/src/pipeline). Every member
 * may, interviewers included. The link is valid for a few minutes, so it is minted on each
 * click and never cached: this is an action rather than part of the cached DAL
 * (lib/dal.ts), and it revalidates nothing because opening a file changes nothing.
 * The ids are checked by the API (ParseUUIDPipe, then the tenant lookup).
 */
export async function getFileDownloadUrl(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
  fileId: string,
): Promise<FileDownloadResult> {
  return mintFileLink(
    companySlug,
    jobSlug,
    applicationId,
    fileId,
    'download',
    'That file could not be found. Reload the page.',
  );
}

/**
 * Mints a link that shows one of an application's files in place (inline disposition), calling
 * GET .../applications/:id/files/:fileId/view. Same rules as `getFileDownloadUrl`: every member
 * may, the link lasts minutes, so it is minted each time the viewer opens and never cached. The
 * API refuses (400) a file whose type the sheet doesn't render inline (`previewKindOf` in
 * @repo/shared); the viewer isn't offered for those, so this is the backstop.
 */
export async function getFileViewUrl(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
  fileId: string,
): Promise<FileDownloadResult> {
  return mintFileLink(
    companySlug,
    jobSlug,
    applicationId,
    fileId,
    'view',
    "This file can't be previewed. Download it instead.",
  );
}

export type AddNoteResult = ActionFailure<'body'> & { ok?: boolean };

/**
 * Adds a note to an application (POST .../applications/:id/notes). Every role
 * may, interviewers included. Notes are append-only, so there is nothing to edit
 * or delete. The detail is cached (lib/dal.ts), so success refreshes the
 * Candidates layout and the sheet open on it.
 */
export async function addApplicationNote(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
  body: string,
  quiet = false,
): Promise<AddNoteResult> {
  const parsed = createNoteSchema.safeParse({ body });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const response = await apiFetch(`${applicationPath(companySlug, jobSlug, applicationId)}/notes`, {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, ['body'], {
      404: () => ({ formError: 'This candidate is no longer part of this job. Reload the page.' }),
    });
  }

  refreshAfterSave(quiet);
  return { ok: true };
}

/**
 * Employees' pipeline action: moves an application to another stage, calling
 * POST /api/companies/:c/jobs/:j/applications/:id/move (apps/api/src/pipeline).
 * Like the other employee actions it re-validates, returns failures rather
 * than throwing, and revalidates so the private-cached DAL (lib/dal.ts) refetches.
 */

export type MoveApplicationResult = ActionFailure<never> & { ok?: boolean };

/**
 * `input.fromStageId` is the stage the person saw the candidate in: the API refuses the move (409)
 * when a colleague has moved them since.
 */
export async function moveApplication(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
  input: Required<MoveApplicationInput>,
  quiet = false,
): Promise<MoveApplicationResult> {
  const parsed = moveApplicationSchema.safeParse(input);
  if (!parsed.success) {
    return { formError: 'Choose a stage from this job.' };
  }

  const response = await apiFetch(`${applicationPath(companySlug, jobSlug, applicationId)}/move`, {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    const failure = await failureFromResponse(response, [], {
      403: () => ({ formError: "You don't have permission to move candidates." }),
      404: () => ({ formError: 'That candidate is no longer part of this job. Reload the page.' }),
      // "Already in that stage" or "Someone else just moved this candidate": our view is stale.
      409: (message) => ({ formError: message }),
    });
    if (response.status === 404 || response.status === 409) {
      // Refresh what the user sees: the page then shows where the candidate really is.
      refreshAfterSave(quiet);
    }
    return failure;
  }

  refreshAfterSave(quiet);
  return { ok: true };
}

export type SaveRatingResult = ActionFailure<never> & { ok?: boolean };

/**
 * Gives or changes the signed-in Member's own Rating on an application, calling
 * PUT .../applications/:id/rating (apps/api/src/pipeline). `overall` is always sent (the API
 * requires it); `criteria` holds only the scores that changed, a number to set one and `null` to
 * clear it. The Member comes from the session, never from here. Every role may, any status.
 *
 * The control calls it from its Save button and returns failures rather than throwing. Success
 * revalidates the candidates page, which re-reads the sheet (everyone's Ratings and the averages)
 * and the board and table (the Average rating) in the same response. A 400 (the Job's Criteria
 * changed under an open sheet) or a 404 revalidates too, so a stale sheet corrects itself.
 */
export async function saveRating(
  companySlug: string,
  jobSlug: string,
  applicationId: string,
  input: SaveRatingInput,
  quiet = false,
): Promise<SaveRatingResult> {
  const parsed = saveRatingSchema.safeParse(input);
  if (!parsed.success) {
    return { formError: parsed.error.issues[0]?.message ?? 'Reload the page and try again.' };
  }

  const response = await apiFetch(`${applicationPath(companySlug, jobSlug, applicationId)}/rating`, {
    method: 'PUT',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    const failure = await failureFromResponse(response, [], {
      // A Criterion the Job no longer uses: the sheet was built from older Criteria.
      400: () => ({ formError: "This job's rating criteria changed. Reload the page and try again." }),
      404: () => ({ formError: 'That candidate is no longer part of this job. Reload the page.' }),
      409: (message) => ({ formError: message }),
    });
    if (response.status === 400 || response.status === 404) {
      refreshAfterSave(quiet);
    }
    return failure;
  }

  refreshAfterSave(quiet);
  return { ok: true };
}
