'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { contentTypeOf, uploadTotal } from '@repo/shared';
import { FileUploadItem } from '@/components/file-upload/file-upload-item';
import { Progress, ProgressLabel, ProgressValue } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { formatFileSize } from '@/lib/format';
import type { FileProgress, SendState, SendStore } from './use-file-uploads';

/** A callback ref defined once, so React calls it only when the element mounts. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/**
 * The questions (`children`), or in their place the progress of a Send with files: one bar for all of
 * them, a row for each, and then "Sending your application…". The questions stay mounted while they
 * are hidden, so every answer and picked file is still there when a Send fails.
 *
 * The live region is outside the screen and always there, because a screen reader only reads what
 * changes in a region it already knows. The percents are not in it.
 *
 * Motion: Animate UI's panel timings as in `CvAutofillNotice`, in 300 ms and out 150 ms with a 12 px
 * shift, none under `useReducedMotion()`. The bar's own motion comes from Animate UI's progress.
 */
export function SendProgress({ store, children }: { store: SendStore; children: ReactNode }) {
  const { progress, announcement } = useSyncExternalStore(store.subscribe, store.get, store.get);
  const reduce = useReducedMotion();
  const questions = useRef<HTMLDivElement>(null);
  const shown = progress !== null;
  const wasShown = useRef(false);

  // The screen took the focus with it. The questionnaire focuses a step it moves to; when the
  // applicant comes back to the step they left, this does.
  useEffect(() => {
    if (wasShown.current && !shown && !questions.current?.contains(document.activeElement)) {
      questions.current?.querySelector<HTMLElement>('[data-slot=questionnaire-item]:not([hidden])')?.focus();
    }
    wasShown.current = shown;
  }, [shown]);

  const hiddenLook = { opacity: 0, y: 12 };
  const shownLook = {
    opacity: 1,
    y: 0,
    transition: { duration: reduce ? 0 : 0.3, ease: [0.23, 1, 0.32, 1] as const },
  };

  return (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {progress && (
        <motion.div initial={reduce ? false : hiddenLook} animate={shownLook}>
          <ProgressScreen progress={progress} />
        </motion.div>
      )}
      <motion.div
        ref={questions}
        hidden={shown}
        initial={false}
        animate={shown ? { ...(reduce ? {} : hiddenLook), transition: { duration: 0 } } : shownLook}
      >
        {children}
      </motion.div>
    </>
  );
}

function ProgressScreen({ progress: { files, sending } }: { progress: NonNullable<SendState['progress']> }) {
  const reduce = useReducedMotion();
  const titleId = useId();
  const total = uploadTotal(files.map(({ picked, upload }) => ({ sizeBytes: picked.file.size, upload })));

  return (
    <div className="flex flex-col gap-5">
      {/* Focused when it appears, like "Application sent", so it's in view and announced. */}
      <h2 id={titleId} ref={focusOnMount} tabIndex={-1} className="font-heading text-base font-semibold outline-none">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={sending ? 'sending' : 'uploading'}
            className="flex items-center gap-2"
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: reduce ? 0 : 0.3, ease: [0.23, 1, 0.32, 1] as const } }}
            exit={{ opacity: 0, y: reduce ? 0 : -12, transition: { duration: reduce ? 0 : 0.15, ease: [0.4, 0, 1, 1] as const } }}
          >
            {sending && <Spinner aria-hidden="true" role="presentation" className="motion-reduce:animate-none" />}
            {sending ? 'Sending your application…' : files.length === 1 ? 'Uploading your file' : 'Uploading your files'}
          </motion.span>
        </AnimatePresence>
      </h2>

      <Progress value={total.percent} aria-labelledby={titleId}>
        {/* With one file its own row says the same percent. */}
        {files.length > 1 && (
          <>
            <ProgressLabel>All files</ProgressLabel>
            <ProgressValue />
          </>
        )}
      </Progress>

      <ul className="flex flex-col gap-2">
        {files.map((file) => (
          <li key={file.picked.id}>
            <FileRow {...file} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function FileRow({ picked: { file }, upload }: FileProgress) {
  const row = { name: file.name, sizeBytes: file.size, contentType: contentTypeOf(file) };
  switch (upload.status) {
    case 'waiting':
      return <FileUploadItem {...row} state="idle" description={`${formatFileSize(file.size)} · waiting`} />;
    case 'uploading':
      return <FileUploadItem {...row} state="uploading" sentBytes={upload.sentBytes} />;
    case 'done':
      return <FileUploadItem {...row} state="done" description={`${formatFileSize(file.size)} · uploaded`} />;
    case 'failed':
      return <FileUploadItem {...row} state="error" description={upload.message} />;
  }
}
