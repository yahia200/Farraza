import { createUpload } from '@/app/actions/applications';
import { GENERIC_FAILURE_MESSAGE } from '@/lib/action-failure';
import { putFile } from '@/lib/put-file';
import type { PickedUpload } from './use-picked-files';

export type UploadResult =
  /** The real file id. */
  | { fileId: string }
  /** This file failed; another try can work. The message is shown as it is. */
  | { failure: string }
  /** No upload is accepted now (too many, or the job is closed or full), so asking for the next file is no use. */
  | { refused: string }
  /** The file can't be read any more, so it has to be picked again. */
  | { gone: true };

const NO_CONNECTION = "We couldn't upload this file. Check your connection and try again.";

/**
 * Whether the file is still there and as it was when it was picked. A read of a file that was changed,
 * moved or deleted since then fails (https://w3c.github.io/FileAPI/, "Errors and exceptions"; browsers
 * only see a change by its time, some to the second). A reduced image is in memory, so it always reads.
 */
export async function isReadable(file: File): Promise<boolean> {
  try {
    await file.slice(0, 1).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

/**
 * Uploads one picked file: asks the Server Action for a presigned URL, then PUTs the bytes straight
 * to the bucket. Never throws. What it answers after `signal` was aborted means nothing.
 */
export async function uploadFile({
  companySlug,
  jobSlug,
  picked,
  onProgress,
  signal,
}: {
  companySlug: string;
  jobSlug: string;
  picked: PickedUpload;
  /** The bytes sent so far. */
  onProgress: (sentBytes: number) => void;
  signal: AbortSignal;
}): Promise<UploadResult> {
  const { file, contentType, durationSeconds, target } = picked;
  try {
    const created = await createUpload(companySlug, jobSlug, {
      ...target,
      originalName: file.name,
      contentType,
      sizeBytes: file.size,
      ...(durationSeconds !== undefined && { durationSeconds }),
    });
    signal.throwIfAborted();
    if (!created.upload) {
      const message = created.formError ?? GENERIC_FAILURE_MESSAGE;
      return created.refusesAll ? { refused: message } : { failure: message };
    }
    const { status } = await putFile({
      url: created.upload.url,
      file,
      contentType: created.upload.contentType,
      onProgress,
      signal,
    });
    if (status >= 200 && status < 300) return { fileId: created.upload.fileId };
    console.error(`The bucket refused an upload with HTTP ${status}`);
    return { failure: "We couldn't upload this file. Please try again." };
  } catch {
    // The action and the PUT both throw when the connection is lost. The PUT also does when the file
    // changed under it, and the browser doesn't say which, so ask the file.
    return (await isReadable(file)) ? { failure: NO_CONNECTION } : { gone: true };
  }
}
