'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { UploadState } from '@repo/shared';
import { isReadable, uploadFile } from './upload-file';
import type { PickedFiles, PickedUpload } from './use-picked-files';

/** One file on the progress screen. */
export interface FileProgress {
  picked: PickedUpload;
  upload: UploadState;
}

/** `failed` waits for "Try again" or "Back to my answers"; from `sending` there is no way back. */
export type SendPhase = 'uploading' | 'failed' | 'sending';

export interface SendState {
  /** What the progress screen shows, or null while the questions are on screen. */
  progress: { files: readonly FileProgress[]; phase: SendPhase } | null;
  /** What a screen reader hears: it changes when a file starts, finishes or fails, not with each percent. */
  announcement: string;
}

/** How the uploads of a Send ended. */
export type UploadsOutcome =
  /** Every file has its real id: the application can be sent. */
  | { kind: 'done' }
  /** "Back to my answers", or the applicant left the page. */
  | { kind: 'back' }
  /** No upload is accepted now. The message is shown as it is. */
  | { kind: 'refused'; message: string }
  /** These files can't be read any more and have to be picked again. */
  | { kind: 'gone'; files: readonly PickedUpload[] };

const NOT_SENT = 'Your application was not sent.';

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

export type FileUploads = ReturnType<typeof useFileUploads>;

/**
 * Uploads the files of an application at Send, one at a time (spec `.scratch/free-tier/spec.md`,
 * "Upload on Send"). `SendProgress` shows how far they are and offers `tryAgain` and `goBack`.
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
  /** Set from the start of `upload` until its outcome. */
  const running = useRef<AbortController | null>(null);
  /** Set while the screen waits for "Try again". */
  const retry = useRef<(() => void) | null>(null);

  /** Stops the uploads, whatever they wait for. Does nothing once the application itself is being sent. */
  const goBack = useCallback(() => running.current?.abort(), []);
  /** Uploads what is missing. A second press does nothing. */
  const tryAgain = useCallback(() => retry.current?.(), []);

  // Leaving the page stops a transfer in progress.
  useEffect(() => goBack, [goBack]);

  const { setOutcome } = pickedFiles;

  /**
   * Shows the progress screen with `files`, and uploads those of them in `toUpload`, in their order.
   * One that fails doesn't stop the others; after the last one the screen waits for the applicant.
   * The screen stays until `close`.
   */
  const upload = useCallback(
    async (files: readonly PickedUpload[], toUpload: readonly PickedUpload[]): Promise<UploadsOutcome> => {
      const controller = new AbortController();
      const { signal } = controller;
      running.current = controller;
      // Everything below waits for this too: a link that was asked for can't be called back, and
      // "Back to my answers" must not wait for it.
      const stopped = new Promise<'stopped'>((resolve) => {
        signal.addEventListener('abort', () => resolve('stopped'), { once: true });
      });

      let rows: readonly FileProgress[] = files.map((picked) => ({
        picked,
        upload: { status: toUpload.includes(picked) ? 'waiting' : 'done' },
      }));
      const show = (phase: SendPhase, announcement = store.get().announcement) =>
        store.set({ progress: { files: rows, phase }, announcement });
      const setRow = (picked: PickedUpload, upload: UploadState) => {
        rows = rows.map((row) => (row.picked === picked ? { picked, upload } : row));
      };
      const end = (outcome: UploadsOutcome, announcement = ''): UploadsOutcome => {
        running.current = null;
        if (outcome.kind === 'done') show('sending', announcement);
        // The screen stays as it is while it leaves.
        else store.set({ ...store.get(), announcement });
        return outcome;
      };

      if (toUpload.length === 0) return end({ kind: 'done' }, 'Sending your application.');

      for (let missing = toUpload; ; missing = rows.filter((row) => row.upload.status !== 'done').map((row) => row.picked)) {
        for (const picked of missing) setRow(picked, { status: 'waiting' });
        show('uploading', '');

        // Before the first upload, so that nobody waits for the others only to be asked for this one.
        const readable = await Promise.race([Promise.all(missing.map(({ file }) => isReadable(file))), stopped]);
        if (readable === 'stopped') return end({ kind: 'back' }, NOT_SENT);
        const gone = missing.filter((_, index) => !readable[index]);
        if (gone.length > 0) return end({ kind: 'gone', files: gone });

        // How the file before ended. Said together with the start of the next one, which comes at once.
        let ended = '';
        let failed = false;
        for (const picked of missing) {
          const { name } = picked.file;
          setRow(picked, { status: 'uploading', sentBytes: 0 });
          show('uploading', `${ended} Uploading ${name}.`.trim());
          const result = await Promise.race([
            uploadFile({
              companySlug,
              jobSlug,
              picked,
              onProgress: (sentBytes) => {
                // One may still come after the applicant went back.
                if (signal.aborted) return;
                setRow(picked, { status: 'uploading', sentBytes });
                show('uploading');
              },
              signal,
            }),
            stopped,
          ]);
          if (result !== 'stopped' && 'fileId' in result) {
            setOutcome(picked.id, result);
            setRow(picked, { status: 'done' });
            ended = `${name} uploaded.`;
          }
          // After a finished file is kept: it may have finished at the same moment.
          if (result === 'stopped' || signal.aborted) return end({ kind: 'back' }, NOT_SENT);
          if ('refused' in result) return end({ kind: 'refused', message: result.refused });
          if ('gone' in result) return end({ kind: 'gone', files: [picked] });
          if ('failure' in result) {
            setOutcome(picked.id, result);
            setRow(picked, { status: 'failed', message: result.failure });
            ended = `${name} was not uploaded. ${result.failure}`;
            failed = true;
          }
        }
        if (!failed) return end({ kind: 'done' }, `${ended} Sending your application.`.trim());

        const pressed = new Promise<'again'>((resolve) => {
          retry.current = () => resolve('again');
        });
        show('failed', `${ended} ${NOT_SENT}`);
        const answer = await Promise.race([pressed, stopped]);
        retry.current = null;
        if (answer === 'stopped') return end({ kind: 'back' }, NOT_SENT);
      }
    },
    [store, companySlug, jobSlug, setOutcome],
  );

  /** Back to the questions. */
  const close = useCallback(() => {
    const { progress, announcement } = store.get();
    store.set({ progress: null, announcement: progress?.phase === 'sending' ? '' : announcement });
  }, [store]);

  return { store, upload, tryAgain, goBack, close };
}
