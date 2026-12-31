'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { UploadState } from '@repo/shared';
import { uploadFile } from './upload-file';
import type { PickedFiles, PickedUpload } from './use-picked-files';

/** One file on the progress screen. */
export interface FileProgress {
  picked: PickedUpload;
  upload: UploadState;
}

export interface SendState {
  /** What the progress screen shows, or null while the questions are on screen. */
  progress: { files: readonly FileProgress[]; sending: boolean } | null;
  /** What a screen reader hears: it changes when a file starts, finishes or fails, not with each percent. */
  announcement: string;
}

/**
 * The state of the progress screen, outside React: it changes many times a second during an upload,
 * and as a state of the apply form each change would draw every question again.
 */
function createSendStore() {
  let state: SendState = { progress: null, announcement: '' };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next: SendState) {
      state = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type SendStore = ReturnType<typeof createSendStore>;

/**
 * Uploads the files of an application at Send, one at a time (spec `.scratch/free-tier/spec.md`,
 * "Upload on Send"). `SendProgress` shows how far they are.
 */
export function useFileUploads({
  companySlug,
  jobSlug,
  pickedFiles,
}: {
  companySlug: string;
  jobSlug: string;
  pickedFiles: PickedFiles;
}) {
  const [store] = useState(createSendStore);
  const current = useRef<AbortController | null>(null);

  // Leaving the page stops a transfer in progress.
  useEffect(() => () => current.current?.abort(), []);

  const { setOutcome } = pickedFiles;

  /**
   * Shows the progress screen with `files`, and uploads those of them in `toUpload`, in their order.
   * One that fails doesn't stop the others. The screen stays until `close`. Resolves to whether every
   * file has its real id now, or to `stopped` when the applicant left the page.
   */
  const upload = useCallback(
    async (files: readonly PickedUpload[], toUpload: readonly PickedUpload[]): Promise<'done' | 'failed' | 'stopped'> => {
      const controller = new AbortController();
      const { signal } = controller;
      current.current = controller;

      let rows: readonly FileProgress[] = files.map((picked) => ({
        picked,
        upload: { status: toUpload.includes(picked) ? 'waiting' : 'done' },
      }));
      const show = (picked: PickedUpload, upload: UploadState, announcement = store.get().announcement) => {
        rows = rows.map((row) => (row.picked === picked ? { picked, upload } : row));
        store.set({ progress: { files: rows, sending: false }, announcement });
      };

      // How the file before ended. Said together with the start of the next one, which comes at once.
      let ended = '';
      let failed = false;
      for (const picked of toUpload) {
        const { name } = picked.file;
        show(picked, { status: 'uploading', sentBytes: 0 }, `${ended} Uploading ${name}.`.trim());
        try {
          const fileId = await uploadFile({
            companySlug,
            jobSlug,
            picked,
            onProgress: (sentBytes) => show(picked, { status: 'uploading', sentBytes }),
            signal,
          });
          setOutcome(picked.id, { fileId });
          show(picked, { status: 'done' });
          ended = `${name} uploaded.`;
        } catch (caught) {
          if (signal.aborted) {
            store.set({ progress: null, announcement: '' });
            return 'stopped';
          }
          const message = caught instanceof Error ? caught.message : 'The upload failed.';
          setOutcome(picked.id, { failure: message });
          show(picked, { status: 'failed', message });
          ended = `${name} was not uploaded. ${message}`;
          failed = true;
        }
      }

      store.set({
        progress: { files: rows, sending: !failed },
        announcement: `${ended} ${failed ? 'Your application was not sent.' : 'Sending your application.'}`.trim(),
      });
      return failed ? 'failed' : 'done';
    },
    [store, companySlug, jobSlug, setOutcome],
  );

  /** Back to the questions. What was said about a failed file stays, so a screen reader can finish it. */
  const close = useCallback(() => {
    const { progress, announcement } = store.get();
    store.set({ progress: null, announcement: progress?.sending ? '' : announcement });
  }, [store]);

  return { store, upload, close };
}
