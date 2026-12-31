import type { Answers, PublicFormField } from './answers.js';
import type { FieldError } from './form-fields.js';

/**
 * The files an applicant picked, before and after their upload. The apply form holds an id that the
 * browser made up when the file was picked, so the file counts as the answer at once. It has the
 * same form as a real file id, so the answer checks work unchanged, but it must never reach the API:
 * Send replaces it with `withRealFileIds`. Pure, so it is tested here; the list itself is in
 * `apps/web/components/apply/use-picked-files.ts`.
 */
export interface PickedFile {
  /** The made-up id, which the form holds. */
  id: string;
  /** The real file id (a `files` row), or null until the file is uploaded. */
  fileId: string | null;
}

/** The parts of an application that can hold a file: the CV, and the answers without their blanks. */
export interface FileAnswers {
  cvFileId?: string;
  answers: Answers;
}

export type RealFileIdsResult =
  | ({ ok: true } & FileAnswers)
  /** Paths as in the API's errors: `cvFileId`, or the question's key. */
  | { ok: false; errors: FieldError[] };

/** The application with each made-up id replaced by the real one, or an error for each file that has none. */
export function withRealFileIds(
  { cvFileId, answers }: FileAnswers,
  fields: readonly PublicFormField[],
  picked: readonly PickedFile[],
): RealFileIdsResult {
  const realId = (id: unknown) => picked.find((file) => file.id === id)?.fileId;
  const errors: FieldError[] = [];

  let realCvId: string | undefined;
  if (cvFileId !== undefined) {
    realCvId = realId(cvFileId) ?? undefined;
    if (!realCvId) errors.push({ path: 'cvFileId', message: 'Upload your CV again.' });
  }

  const replaced: Answers = { ...answers };
  for (const { key, type } of fields) {
    if (type !== 'file' || !(key in answers)) continue;
    const fileId = realId(answers[key]);
    if (fileId) replaced[key] = fileId;
    else errors.push({ path: key, message: 'Upload this file again.' });
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, cvFileId: realCvId, answers: replaced };
}

/**
 * The picked files that belong to the application: the CV first, then in the order of the form. An id
 * without a file in the list is left out; `withRealFileIds` reports it.
 */
export function filesOf<T extends PickedFile>(
  { cvFileId, answers }: FileAnswers,
  fields: readonly PublicFormField[],
  picked: readonly T[],
): T[] {
  const ids = [cvFileId, ...fields.filter(({ type }) => type === 'file').map(({ key }) => answers[key])];
  return ids.map((id) => picked.find((file) => file.id === id)).filter((file) => file !== undefined);
}

/** Those of `filesOf` that still need an upload before the application can be sent, in the same order. */
export function filesToUpload<T extends PickedFile>(
  application: FileAnswers,
  fields: readonly PublicFormField[],
  picked: readonly T[],
): T[] {
  return filesOf(application, fields, picked).filter(({ fileId }) => fileId === null);
}
