'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useId, useRef, useState } from 'react';
import { contentTypeOf, type DeclaredFile, type FieldError } from '@repo/shared';
import { FileDropzone } from '@/components/file-upload/file-dropzone';
import { FileUploadItem } from '@/components/file-upload/file-upload-item';
import { QuestionnaireChoices, QuestionnaireInput } from '@/components/ui/questionnaire';
import { formatFileSize } from '@/lib/format';
import { prepareFile, type PrepareStage } from './prepare-file';
import type { PickedFiles, UploadTarget } from './use-picked-files';

/**
 * The file picker shared by the CV step and every Attachment step: choosing or dropping a file
 * (`FileDropzone`, one file) checks it in the browser and makes a large image smaller
 * (`prepareFile`), and reports it (`onPick`). Nothing is uploaded here: Send does that
 * (`use-file-uploads.ts`). An id made up here goes into the form, through `onChange`; `pickedFiles`
 * links it to the file and to its real id, which Send puts in its place. The file stays in memory
 * and is never saved locally. It is shown as a `FileUploadItem` (a shadcn Attachment).
 *
 * The questionnaire's Input has no file type, so this is a custom control inside a regular
 * `QuestionnaireItem` (shadcn Questionnaire: https://ui.shadcn.com/docs/react/questionnaire). The
 * questionnaire counts a step as answered only when one of its own controls has a value, so a
 * read-only text input mirrors the id. That is what lets "Next" and "Send" work on the step.
 */
export function UploadControl({
  target,
  accept,
  check,
  pickedFiles,
  value,
  onChange,
  onBusyChange,
  onPick,
  hideDropzoneWithFile = false,
}: {
  target: UploadTarget;
  /** The file input's `accept` attribute; it only steers the chooser. */
  accept: string;
  /** The first problem with the picked file, or null. Its message is shown as is. */
  check: (file: DeclaredFile) => FieldError | null;
  /** The form's list of picked files (`usePickedFiles`), where this one is kept. */
  pickedFiles: PickedFiles;
  /** The made-up id of the picked file, or null. */
  value: string | null;
  onChange: (id: string | null) => void;
  /**
   * True while a picked file is made ready (a smaller image, the length of a video), so the form can
   * hold back Next, Skip and Send. Never for a CV: its checks take no time.
   */
  onBusyChange?: (busy: boolean) => void;
  /**
   * The file that Send will upload (a File) or no file any more (null: removed, or the new pick was
   * refused). Not called when a drop of several files is refused: that picks nothing, and a file
   * already there stays. The CV step uses it to start reading the CV's text.
   */
  onPick?: (file: File | null) => void;
  /**
   * The drop zone leaves while a file is shown and comes back when it is removed, so another file
   * can only be picked after Remove. The CV step uses it.
   */
  hideDropzoneWithFile?: boolean;
}) {
  const inputId = useId();
  /** The file being made ready: a large image is shrunk, a video's or audio file's length is read. */
  const [preparing, setPreparing] = useState<{ file: File; stage: PrepareStage } | null>(null);
  /** Why a chosen file was turned away. */
  const [rejection, setRejection] = useState<string>();
  const current = useRef<AbortController | null>(null);
  const reduceMotion = useReducedMotion();
  // Both halves of the swap (zone out, file in, and back) share this, so the height in between
  // moves one way only. Without `hideDropzoneWithFile` nothing is animated.
  const swap = {
    duration: hideDropzoneWithFile && !reduceMotion ? 0.3 : 0,
    ease: [0.23, 1, 0.32, 1] as const,
  };

  // Follows the form's value: when the server refused the file, the form clears it and the file goes.
  const picked = pickedFiles.files.find(({ id }) => id === value);
  const compressing = preparing?.stage === 'compressing';
  const shownFile = compressing ? preparing.file : picked?.file;

  /** Stops what is going on and clears the step's answer, for a new pick or for none. */
  function clear() {
    current.current?.abort();
    current.current = null;
    if (value !== null) pickedFiles.remove(value);
    setPreparing(null);
    setRejection(undefined);
    onBusyChange?.(false);
    onChange(null);
  }

  /** A new file: check it and make it ready, then it is the answer. */
  async function pick(file: File) {
    clear();
    const controller = new AbortController();
    current.current = controller;

    const prepared = await prepareFile({
      picked: file,
      check,
      onStage: (stage) => {
        setPreparing({ file, stage });
        onBusyChange?.(true);
      },
      signal: controller.signal,
    });
    if (!prepared || controller.signal.aborted) return; // removed or replaced meanwhile
    setPreparing(null);
    onBusyChange?.(false);

    if ('error' in prepared) {
      onPick?.(null);
      setRejection(prepared.error);
      return;
    }
    onChange(pickedFiles.add(target, prepared).id);
    onPick?.(prepared.file);
  }

  function remove() {
    clear();
    onPick?.(null);
  }

  return (
    <QuestionnaireChoices className="flex flex-col gap-3">
      {/* The zone's file input is what gets keyboard focus (Enter or Space opens the chooser);
          dropping a file is an addition for pointers. Several files at once are refused.
          The height collapse follows `components/dashboard/branding-card.tsx`. `overflow-hidden`
          would clip the zone's focus ring, hence the -m-1 / p-1 pair.
          The collapsed bottom margin (-8px, with the -4px top) cancels the column's `gap-3`, so
          nothing jumps when the zone is unmounted. */}
      <AnimatePresence initial={false}>
        {!(hideDropzoneWithFile && shownFile) && (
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
                disabled={preparing !== null}
                aria-describedby={`${inputId}-status`}
                title={shownFile ? 'Drop a different file here, or browse' : undefined}
                onFiles={([file]) => void pick(file)}
                // Nothing was picked, so only the message shows: a file already there stays, here and in the form.
                onReject={setRejection}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div id={`${inputId}-status`} aria-live="polite" className="flex flex-col gap-2">
        {preparing?.stage === 'measuring' && <p className="text-sm text-muted-foreground">Checking the length of your file…</p>}
        {rejection && <p className="text-sm text-destructive">{rejection}</p>}

        <AnimatePresence initial={false}>
          {shownFile && (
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
                state={compressing ? 'processing' : picked?.failure ? 'error' : 'done'}
                description={
                  compressing
                    ? 'Reducing the image size…'
                    : (picked?.failure ??
                      [
                        formatFileSize(shownFile.size),
                        picked?.reducedFrom !== undefined && `reduced from ${formatFileSize(picked.reducedFrom)}`,
                        // Uploaded: at an earlier Send that failed for another reason.
                        picked?.fileId ? 'uploaded' : 'uploads when you send',
                      ]
                        .filter(Boolean)
                        .join(' · '))
                }
                onRemove={remove}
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
        value={value ?? ''}
        onChange={() => {}}
      />
    </QuestionnaireChoices>
  );
}
