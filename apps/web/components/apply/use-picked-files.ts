'use client';

import { useCallback, useRef, useState } from 'react';
import type { PickedFile } from '@repo/shared';
import type { PreparedFile } from './prepare-file';

/** What a file is for, as the API's create-upload request says it (`purpose`, and the question for an answer). */
export type UploadTarget = { purpose: 'cv' } | { purpose: 'answer'; fieldKey: string };

/** A picked file with everything its upload needs. */
export interface PickedUpload extends PickedFile, PreparedFile {
  target: UploadTarget;
  /** Why its upload failed at the last Send, shown on its question. */
  failure?: string;
}

export type PickedFiles = ReturnType<typeof usePickedFiles>;

/**
 * The files picked in the apply form. The form itself holds only the made-up id of each, so a File
 * never enters it; this list links that id to the file and, once uploaded, to its real file id
 * (`picked-files.ts` in `@repo/shared` has the rules, tested there).
 *
 * `files` is for drawing. `list()` is the latest list, for a Send that is running: it must see the
 * real ids it has just stored, not its render's.
 */
export function usePickedFiles() {
  const [files, setFiles] = useState<readonly PickedUpload[]>([]);
  const latest = useRef(files);

  const change = useCallback((next: readonly PickedUpload[]) => {
    latest.current = next;
    setFiles(next);
  }, []);

  /** Adds a file that passed its checks, under a new made-up id. */
  const add = useCallback(
    (target: UploadTarget, prepared: PreparedFile): PickedUpload => {
      const picked = { ...prepared, target, id: crypto.randomUUID(), fileId: null };
      change([...latest.current, picked]);
      return picked;
    },
    [change],
  );

  /** The outcome of an upload: the real file id, or why it failed. */
  const setOutcome = useCallback(
    (id: string, outcome: { fileId: string } | { failure: string }) => {
      change(latest.current.map((file) => (file.id === id ? { ...file, failure: undefined, ...outcome } : file)));
    },
    [change],
  );

  /** Forgets a file that was removed, replaced or refused. */
  const remove = useCallback(
    (id: string) => {
      change(latest.current.filter((file) => file.id !== id));
    },
    [change],
  );

  const list = useCallback(() => latest.current, []);

  return { files, add, setOutcome, remove, list };
}
