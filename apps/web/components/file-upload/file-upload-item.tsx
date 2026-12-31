'use client';

import {
  FileAudioIcon,
  FileIcon,
  FileImageIcon,
  FileTextIcon,
  FileVideoIcon,
  FileWarningIcon,
  XIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from '@/components/ui/attachment';
import { Spinner } from '@/components/ui/spinner';
import { formatFileSize, formatSentSize } from '@/lib/format';

/** The shadcn Attachment states, which a file being picked and sent goes through. `idle` waits for its turn. */
export type FileUploadState = 'idle' | 'uploading' | 'processing' | 'error' | 'done';

/** The icon for a file's content type: image, audio and video get their own, documents a page, anything else a plain file. */
function FileTypeIcon({ contentType }: { contentType: string }) {
  if (contentType.startsWith('image/')) return <FileImageIcon aria-hidden="true" />;
  if (contentType.startsWith('audio/')) return <FileAudioIcon aria-hidden="true" />;
  if (contentType.startsWith('video/')) return <FileVideoIcon aria-hidden="true" />;
  if (
    contentType === 'application/pdf' ||
    contentType.startsWith('text/') ||
    contentType.includes('wordprocessingml') ||
    contentType === 'application/msword'
  ) {
    return <FileTextIcon aria-hidden="true" />;
  }
  return <FileIcon aria-hidden="true" />;
}

/**
 * One chosen file as a shadcn Attachment (https://ui.shadcn.com/docs/components/base/attachment):
 * a file-type icon, name, a line under it, and Remove (plus Try again when it failed). The
 * Attachment's `state` drives the look: the name shimmers while uploading or processing, and an
 * error is red. An upload reads like the docs' first example: a spinner, the percent and size sent
 * under the name, and with `onRemove` a button that cancels it. There is no progress bar.
 * Show several in an `AttachmentGroup` or a plain column. It only displays; the consumer owns the
 * upload and passes its progress in (`FileDropzone` is the picker that goes with it).
 */
export function FileUploadItem({
  name,
  sizeBytes,
  contentType,
  state,
  sentBytes = 0,
  description,
  onRemove,
  onRetry,
}: {
  /** The user's own file name: React escapes it, and it can be long (it is truncated, with the full name on hover). */
  name: string;
  sizeBytes: number;
  /** The file's content type, which picks the icon. */
  contentType: string;
  state: FileUploadState;
  /** For `state` `uploading`: the default line under the name is "Uploading · 42% · 10.5 of 25.0 MB". */
  sentBytes?: number;
  /** The line under the name; defaults to the upload progress, else the size. An error's message goes here. */
  description?: ReactNode;
  /** Shows the Remove button (Cancel upload while `state` is `uploading`). */
  onRemove?: () => void;
  /** Shows Try again, only for `state` `error`. */
  onRetry?: () => void;
}) {
  return (
    <Attachment state={state} className="w-full">
      <AttachmentMedia>
        {state === 'processing' || state === 'uploading' ? (
          // Spinner is a status role by default; the line under the name already says what is going on.
          <Spinner aria-hidden="true" role="presentation" className="motion-reduce:animate-none" />
        ) : state === 'error' ? (
          <FileWarningIcon aria-hidden="true" />
        ) : (
          <FileTypeIcon contentType={contentType} />
        )}
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle title={name}>{name}</AttachmentTitle>
        {/* The percent changes many times a second; the caller's live region must not read each one out. */}
        <AttachmentDescription
          aria-live={state === 'uploading' ? 'off' : undefined}
          // A reason has to be read whole, so it wraps. Everything else is cut, as the name is.
          className={state === 'error' ? 'whitespace-normal' : undefined}
        >
          {description ??
            (state === 'uploading'
              ? `Uploading · ${sizeBytes > 0 ? Math.floor((sentBytes / sizeBytes) * 100) : 0}% · ${formatSentSize(sentBytes, sizeBytes)}`
              : formatFileSize(sizeBytes))}
        </AttachmentDescription>
      </AttachmentContent>
      {(onRemove || (state === 'error' && onRetry)) && (
        <AttachmentActions>
          {state === 'error' && onRetry && (
            <AttachmentAction size="sm" variant="outline" aria-label={`Try again: ${name}`} onClick={onRetry}>
              Try again
            </AttachmentAction>
          )}
          {onRemove && (
            <AttachmentAction size="icon-sm" aria-label={state === 'uploading' ? `Cancel uploading ${name}` : `Remove ${name}`} onClick={onRemove}>
              <XIcon />
            </AttachmentAction>
          )}
        </AttachmentActions>
      )}
    </Attachment>
  );
}
