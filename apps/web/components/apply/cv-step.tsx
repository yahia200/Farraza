'use client';

import { CV_ACCEPT_HINT, CV_CONTENT_TYPES, checkCvFile } from '@repo/shared';
import {
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireItem,
  QuestionnaireTitle,
} from '@/components/ui/questionnaire';
import { CvAutofillNotice } from './cv-autofill-notice';
import { UploadControl } from './upload-control';
import type { PickedFiles } from './use-picked-files';

/** What the file chooser offers: extensions as well as types, as some systems report no type for .docx. */
const ACCEPT = ['.pdf', '.docx', ...CV_CONTENT_TYPES].join(',');

const CV_TARGET = { purpose: 'cv' } as const;

/**
 * The CV, the first step of the apply form when the job asks for one (ADR-0002). The title, hint
 * and messages are the CV's; picking and checking the file is `UploadControl`, which
 * the Attachment steps share. Its rules are fixed (`checkCvFile`), not a question's settings.
 */
export function CvStep({
  pickedFiles,
  required,
  value,
  error,
  onChange,
  onPick,
  filledCount,
}: {
  /** The form's list of picked files, where this one is kept. */
  pickedFiles: PickedFiles;
  required: boolean;
  /** The made-up id of the picked file, or null. */
  value: string | null;
  /** The form's message for this step, if any. */
  error?: string;
  onChange: (id: string | null) => void;
  /** The picked file, or null when it was removed or refused: starts or cancels reading its text. */
  onPick: (file: File | null) => void;
  /** How many form values are still untouched suggestions from the CV (0 hides the notice). */
  filledCount: number;
}) {
  const label = required ? 'Upload your CV' : 'Upload your CV (optional)';

  return (
    <QuestionnaireItem name="cvFileId" required={required} invalid={Boolean(error)}>
      <QuestionnaireTitle>{label}</QuestionnaireTitle>
      <QuestionnaireDescription>{CV_ACCEPT_HINT}.</QuestionnaireDescription>

      <UploadControl
        target={CV_TARGET}
        accept={ACCEPT}
        check={checkCvFile}
        pickedFiles={pickedFiles}
        value={value}
        onChange={onChange}
        onPick={onPick}
        hideDropzoneWithFile
      />

      <CvAutofillNotice count={filledCount} />

      <QuestionnaireError>
        {error ?? (required ? 'Upload your CV to continue.' : 'Upload your CV, or skip this step.')}
      </QuestionnaireError>
    </QuestionnaireItem>
  );
}
