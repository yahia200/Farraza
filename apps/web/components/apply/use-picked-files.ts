'use client';

import { useCallback, useRef } from 'react';
import type { PickedFile } from '@repo/shared';
import type { PreparedFile } from './prepare-file';

/** What a file is for, as the API's create-upload request says it (`purpose`, and the question for an answer). */
export type UploadTarget = { purpose: 'cv' } | { purpose: 'answer'; fieldKey: string };

/** A picked file with everything its upload needs. */
export interface PickedUpload extends PickedFile, PreparedFile {
  target: UploadTarget;
}

export type PickedFiles = ReturnType<typeof usePickedFiles>;

/**
 * The files picked in the apply form. The form itself holds only the made-up id of each, so a File
 * never enters it; this list links that id to the file and, once uploaded, to its real file id
 * (`picked-files.ts` in `@repo/shared` has the rules, tested there).
 *
 * A ref, because nothing on screen is drawn from the list, and an upload or a Send that is still
 * running must see the latest one, not its render's.
 */
export function usePickedFiles() {
  const files = useRef<readonly PickedUpload[]>([]);

  /** Adds a file that passed its checks, under a new made-up id. */
  const add = useCallback((target: UploadTarget, prepared: PreparedFile): PickedUpload => {
    const picked = { ...prepared, target, id: crypto.randomUUID(), fileId: null };
    files.current = [...files.current, picked];
    return picked;
  }, []);

  const setFileId = useCallback((id: string, fileId: string) => {
    files.current = files.current.map((file) => (file.id === id ? { ...file, fileId } : file));
  }, []);

  /** Forgets a file that was removed or replaced. */
  const remove = useCallback((id: string) => {
    files.current = files.current.filter((file) => file.id !== id);
  }, []);

  const list = useCallback(() => files.current, []);

  return { add, setFileId, remove, list };
}
