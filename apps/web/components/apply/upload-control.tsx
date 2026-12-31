'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { contentTypeOf, type DeclaredFile, type FieldError } from '@repo/shared';
import { FileDropzone } from '@/components/file-upload/file-dropzone';
import { FileUploadItem } from '@/components/file-upload/file-upload-item';
import { QuestionnaireChoices, QuestionnaireInput } from '@/components/ui/questionnaire';
import { formatFileSize } from '@/lib/format';
import { prepareFile } from './prepare-file';
import { uploadFile } from './upload-file';
import type { PickedFiles, PickedUpload, UploadTarget } from './use-picked-files';

type Upload =
  /** A large image being shrunk in the browser before it is sent (ticket 08). */
  | { file: File; status: 'compressing' }
  | { picked: PickedUpload; status: 'sending'; percent: number }
  | { picked: PickedUpload; status: 'failed'; message: string }
  | { picked: PickedUpload; status: 'sent' };

/**
 * The file picker shared by the CV step and every Attachment step: choosing or dropping a file
 * (`FileDropzone`, one file) checks it in the browser (`prepareFile`), then reports it (`onPick`) and
 * uploads it (`uploadFile`), three separate steps. Only an id made up here goes into the form,
 * through `onChange`; `pickedFiles` links it to the file and to its real id, which Send puts in its
 * place. The file stays in memory and is never saved locally. It is shown as a `FileUploadItem`
 * (a shadcn Attachment).
 *
 * The questionnaire's Input has no file type, so this is a custom control inside a regular
 * `QuestionnaireItem` (shadcn Questionnaire: https://ui.shadcn.com/docs/react/questionnaire). The
 * questionnaire counts a step as answered only when one of its own controls has a value, so a
 * read-only text input mirrors the id. That is what lets "Next" and "Send" work on the step.
 */
export function UploadControl({
  companySlug,
  jobSlug,
  target,
  accept,
  check,
  pickedFiles,
  value,
  onChange,
  onBusyChange,
  onPick,
  onTryAgain,
  hideDropzoneWithFile = false,
}: {
  companySlug: string;
  jobSlug: string;
  target: UploadTarget;
  /** The file input's `accept` attribute; it only steers the chooser. */
  accept: string;
  /** The first problem with the picked file, or null. Runs before any request; its message is shown as is. */
  check: (file: DeclaredFile) => FieldError | null;
  /** The form's list of picked files (`usePickedFiles`), where this one is kept. */
  pickedFiles: PickedFiles;
  /** The made-up id of the picked file, or null. */
  value: string | null;
  onChange: (id: string | null) => void;
  /** True while a file is being sent, so the form can hold back Next, Skip and Send. */
  onBusyChange: (busy: boolean) => void;
  /**
   * The file that will be uploaded (a File) or no file any more (null: removed, or the new pick was
   * refused). Not called for "Try again", nor when a drop of several files is refused: that picks
   * nothing, and a file already there stays. The CV step uses it to start reading the CV's text.
   */
  onPick?: (file: File | null) => void;
  /** "Try again" was pressed: the file of the last `onPick` is being sent once more. */
  onTryAgain?: () => void;
  /**
   * The drop zone leaves while a file is shown and comes back when it is removed, so another file
   * can only be picked after Remove. The CV step uses it.
   */
  hideDropzoneWithFile?: boolean;
}) {
  const inputId = useId();
  const [upload, setUpload] = useState<Upload | null>(null);
  /** Why a chosen file was turned away before any request. */
  const [rejection, setRejection] = useState<string>();
  /** True while the length of a video or audio file is being read. */
  const [measuring, setMeasuring] = useState(false);
  const current = useRef<AbortController | null>(null);
  const reduceMotion = useReducedMotion();
  // Both halves of the swap (zone out, file in, and back) share this, so the height in between
  // moves one way only. Without `hideDropzoneWithFile` nothing is animated.
  const swap = {
    duration: hideDropzoneWithFile && !reduceMotion ? 0.3 : 0,
    ease: [0.23, 1, 0.32, 1] as const,
  };

  // Leaving the page (or this step being unmounted) stops a transfer in progress.
  useEffect(() => () => current.current?.abort(), []);

  // The form can clear the id (the server refused the file): then there is nothing uploaded any more.
  const shown = upload?.status === 'sent' && value === null ? null : upload;
  const sending = shown?.status === 'sending' || shown?.status === 'compressing' || measuring;

  function stop() {
    current.current?.abort();
    current.current = null;
  }

  /** Stops what is going on and clears the step's answer, for a new pick or for none. */
  function clear() {
    stop();
    if (upload && upload.status !== 'compressing') pickedFiles.remove(upload.picked.id);
    setMeasuring(false);
    setRejection(undefined);
    onChange(null);
  }

  /** A new file: check it, start reading the CV, then upload it. */
  async function pick(file: File) {
    clear();
    const controller = new AbortController();
    current.current = controller;

    const prepared = await prepareFile({
      picked: file,
      check,
      onStage: (stage) => {
        if (stage === 'compressing') setUpload({ file, status: 'compressing' });
        else setMeasuring(true);
        onBusyChange(true);
      },
      signal: controller.signal,
    });
    if (!prepared || controller.signal.aborted) return; // removed or replaced meanwhile
    setMeasuring(false);

    if ('error' in prepared) {
      setUpload(null);
      onPick?.(null);
      onBusyChange(false);
      setRejection(prepared.error);
      return;
    }

    const picked = pickedFiles.add(target, prepared);
    // Reading starts here, beside the upload, and nothing waits for it.
    onPick?.(prepared.file);
    await send(picked, controller);
  }

  /** "Try again": the file passed its checks and is already the one to send, so it isn't a new pick. */
  function tryAgain(picked: PickedUpload) {
    stop();
    const controller = new AbortController();
    current.current = controller;
    setRejection(undefined);
    onTryAgain?.();
    void send(picked, controller);
  }

  async function send(picked: PickedUpload, { signal }: AbortController) {
    setUpload({ picked, status: 'sending', percent: 0 });
    onChange(picked.id);
    onBusyChange(true);
    try {
      const fileId = await uploadFile({
        companySlug,
        jobSlug,
        picked,
        onProgress: (percent) => setUpload({ picked, status: 'sending', percent }),
        signal,
      });
      pickedFiles.setFileId(picked.id, fileId);
      setUpload({ picked, status: 'sent' });
      // Once more: a Send answered meanwhile may have cleared the answer because of the file before this one.
      onChange(picked.id);
    } catch (caught) {
      if (signal.aborted) return;
      setUpload({
        picked,
        status: 'failed',
        message: caught instanceof Error ? caught.message : 'The upload failed.',
      });
      // Until it is uploaded, a failed file is no answer.
      onChange(null);
    }
    // Reached when this upload wasn't replaced or removed meanwhile (those return above).
    onBusyChange(false);
  }

  function remove() {
    clear();
    setUpload(null);
    onPick?.(null);
    onBusyChange(false);
  }

  const shownFile = shown?.status === 'compressing' ? shown.file : shown?.picked.file;
  const reducedFrom = shown?.status === 'compressing' ? undefined : shown?.picked.reducedFrom;
  const state =
    shown?.status === 'compressing' ? 'processing' : shown?.status === 'failed' ? 'error' : shown?.status === 'sent' ? 'done' : 'uploading';

  return (
    <QuestionnaireChoices className="flex flex-col gap-3">
      {/* The zone's file input is what gets keyboard focus (Enter or Space opens the chooser);
          dropping a file is an addition for pointers. Several files at once are refused.
          The height collapse follows `components/dashboard/branding-card.tsx`. `overflow-hidden`
          would clip the zone's focus ring, hence the -m-1 / p-1 pair.
          The collapsed bottom margin (-8px, with the -4px top) cancels the column's `gap-3`, so
          nothing jumps when the zone is unmounted. */}
      <AnimatePresence initial={false}>
        {!(hideDropzoneWithFile && shown) && (
          <motion.div
            key="dropzone"
            className="-m-1 overflow-hidden"
            initial={{ opacity: 0, height: 0, marginBottom: -8 }}
            animate={{ opacity: 1, height: 'auto', marginBottom: -4 }}
            exit={{ opacity: 0, height: 0, marginBottom: -8 }}
            transition={swap}
          >
            <div className="p-1">
              <FileDropzone
                accept={accept}
                disabled={sending}
                aria-describedby={`${inputId}-status`}
                title={shown ? 'Drop a different file here, or browse' : undefined}
                onFiles={([file]) => void pick(file)}
                // Nothing was picked, so only the message shows: a file already there stays, here and in the form.
                onReject={setRejection}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div id={`${inputId}-status`} aria-live="polite" className="flex flex-col gap-2">
        {measuring && <p className="text-sm text-muted-foreground">Checking the length of your file…</p>}
        {rejection && <p className="text-sm text-destructive">{rejection}</p>}

        <AnimatePresence initial={false}>
          {shown && shownFile && (
            <motion.div
              key="file"
              className="overflow-hidden"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={swap}
            >
              <FileUploadItem
                name={shownFile.name}
                sizeBytes={shownFile.size}
                contentType={contentTypeOf(shownFile)}
                state={state}
                percent={shown.status === 'sending' ? shown.percent : undefined}
                description={
                  shown.status === 'compressing'
                    ? 'Reducing the image size…'
                    : shown.status === 'failed'
                      ? shown.message
                      : shown.status === 'sending'
                        ? undefined // the item's own "Uploading · 42%"
                        : [
                            formatFileSize(shownFile.size),
                            reducedFrom !== undefined && `reduced from ${formatFileSize(reducedFrom)}`,
                            'uploaded',
                          ]
                            .filter(Boolean)
                            .join(' · ')
                }
                onRemove={remove}
                onRetry={shown.status === 'failed' ? () => tryAgain(shown.picked) : undefined}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <QuestionnaireInput
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        // Empty while the file is being sent, so the questionnaire doesn't move on or submit yet.
        value={sending ? '' : (value ?? '')}
        onChange={() => {}}
      />
    </QuestionnaireChoices>
  );
}
