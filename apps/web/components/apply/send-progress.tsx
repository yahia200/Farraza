'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { contentTypeOf, uploadTotal } from '@repo/shared';
import { FileUploadItem } from '@/components/file-upload/file-upload-item';
import { Button } from '@/components/ui/button';
import { Progress, ProgressLabel, ProgressValue } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { formatFileSize } from '@/lib/format';
import type { FileProgress, FileUploads, SendPhase, SendState } from './use-file-uploads';

/** `returnValue` is for Chrome and Edge before 119: https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event */
function askBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

const TITLES = {
  uploading: 'Uploading your files',
  failed: "Your application isn't sent yet",
  sending: 'Sending your application…',
} satisfies Record<SendPhase, string>;

const EXIT_MS = 150;

/** Animate UI's panel timings and its 12 px shift, as in `CvAutofillNotice`. */
const MOTION = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.23, 1, 0.32, 1] } },
  exit: { opacity: 0, y: -12, transition: { duration: EXIT_MS / 1000, ease: [0.4, 0, 1, 1] } },
} as const;
const NO_MOTION = {
  initial: false,
  animate: { opacity: 1, y: 0, transition: { duration: 0 } },
  exit: { opacity: 0, transition: { duration: 0 } },
} as const;
/** Where the questions wait while the progress screen is in their place. */
const OUT_OF_SIGHT = { ...MOTION.initial, transition: { duration: 0 } } as const;

/**
 * The questions (`children`), or in their place the progress of a Send with files: one bar for all of
 * them, a row for each, and then "Sending your application…". The questions stay mounted while they
 * are hidden, so every answer and picked file is still there when a Send fails. Until the Send is over
 * or the applicant goes back, closing or reloading the page brings up the browser's own warning.
 *
 * The live region is outside the screen and always there, because a screen reader only reads what
 * changes in a region it already knows. The percents are not in it.
 *
 * Motion: one of the two leaves in 150 ms, and only then the other takes its place and comes in within
 * 300 ms, so the page never holds both. Under `useReducedMotion()` they change places at once. The bar's
 * own motion comes from Animate UI's progress.
 */
export function SendProgress({ uploads, children }: { uploads: FileUploads; children: ReactNode }) {
  const { store } = uploads;
  const { progress, announcement } = useSyncExternalStore(store.subscribe, store.get, store.get);
  const reduce = useReducedMotion();
  const motions = reduce ? NO_MOTION : MOTION;
  const questions = useRef<HTMLDivElement>(null);
  const sending = progress !== null;

  // What the page holds: the screen with this progress, or the questions (null). While one of the two
  // leaves, this is still the one that leaves, and `progress` already the other.
  const [onPage, setOnPage] = useState(progress);
  const leaving = !reduce && (onPage !== null) !== sending;
  if (!leaving && onPage !== progress) setOnPage(progress);

  // A timer and not Motion's "animation complete": a page that is in the background draws no frames, so
  // there an animation never ends. A change of mind meanwhile clears it.
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setOnPage(store.get().progress), EXIT_MS);
    return () => clearTimeout(timer);
  }, [leaving, store]);

  // The questions lose the focus when they leave, and get it back once they can take it again. The
  // questionnaire's own focus on a step it moves to comes too early for that: they are still hidden.
  // `data-active` and not "the visible one": the step it left stays visible until its own exit is over.
  const lostFocus = useRef(false);
  const away = leaving || onPage !== null;
  useEffect(() => {
    if (lostFocus.current && !away && !questions.current?.contains(document.activeElement)) {
      questions.current?.querySelector<HTMLElement>('[data-slot=questionnaire-item][data-active]')?.focus();
    }
    lostFocus.current = away;
  }, [away]);

  useEffect(() => {
    if (!sending) return;
    window.addEventListener('beforeunload', askBeforeLeaving);
    return () => window.removeEventListener('beforeunload', askBeforeLeaving);
  }, [sending]);

  return (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {/* `inert`: the one that leaves takes no more clicks or typing. After Send no answer may change. */}
      {onPage && (
        <motion.div inert={leaving} initial={motions.initial} animate={leaving ? motions.exit : motions.animate}>
          <ProgressScreen progress={progress ?? onPage} onTryAgain={uploads.tryAgain} onBack={uploads.goBack} />
        </motion.div>
      )}
      <motion.div
        ref={questions}
        hidden={onPage !== null}
        inert={leaving}
        initial={false}
        animate={onPage && !reduce ? OUT_OF_SIGHT : leaving ? motions.exit : motions.animate}
      >
        {children}
      </motion.div>
    </>
  );
}

function ProgressScreen({
  progress: { files, phase },
  onTryAgain,
  onBack,
}: {
  progress: NonNullable<SendState['progress']>;
  onTryAgain: () => void;
  onBack: () => void;
}) {
  const motions = useReducedMotion() ? NO_MOTION : MOTION;
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const total = uploadTotal(files.map(({ picked, upload }) => ({ sizeBytes: picked.file.size, upload })));

  // Like "Application sent", so it's in view and announced.
  useEffect(() => title.current?.focus(), []);

  // "Try again" goes when it is pressed, and "Back to my answers" when the sending starts. Focus that
  // was on them goes to the title, or it would fall to the page.
  useEffect(() => {
    const focused = document.activeElement;
    if (focused === document.body || (phase === 'sending' && footer.current?.contains(focused))) title.current?.focus();
  }, [phase]);

  return (
    <div className="flex flex-col gap-5">
      <h2 id={titleId} ref={title} tabIndex={-1} className="font-heading text-base font-semibold outline-none">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={phase} className="flex items-center gap-2" {...motions}>
            {phase === 'sending' && <Spinner aria-hidden="true" role="presentation" className="motion-reduce:animate-none" />}
            {phase === 'uploading' && files.length === 1 ? 'Uploading your file' : TITLES[phase]}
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
            <FileRow {...file} onTryAgain={phase === 'failed' ? onTryAgain : undefined} />
          </li>
        ))}
      </ul>

      {/* From "Sending your application…" there is no way back: it may be stored already. */}
      <AnimatePresence initial={false}>
        {phase !== 'sending' && (
          <motion.div key="footer" ref={footer} {...motions}>
            <Button type="button" variant="outline" onClick={onBack}>
              Back to my answers
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FileRow({ picked: { file }, upload, onTryAgain }: FileProgress & { onTryAgain?: () => void }) {
  const row = { name: file.name, sizeBytes: file.size, contentType: contentTypeOf(file) };
  switch (upload.status) {
    case 'waiting':
      return <FileUploadItem {...row} state="idle" description={`${formatFileSize(file.size)} · waiting`} />;
    case 'uploading':
      return <FileUploadItem {...row} state="uploading" sentBytes={upload.sentBytes} />;
    case 'done':
      return <FileUploadItem {...row} state="done" description={`${formatFileSize(file.size)} · uploaded`} />;
    case 'failed':
      return <FileUploadItem {...row} state="error" description={upload.message} onRetry={onTryAgain} />;
  }
}
