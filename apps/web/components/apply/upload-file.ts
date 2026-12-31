import { createUpload } from '@/app/actions/applications';
import { GENERIC_FAILURE_MESSAGE } from '@/lib/action-failure';
import { putFile } from '@/lib/put-file';
import type { PickedUpload } from './use-picked-files';

/**
 * Uploads one picked file: asks the Server Action for a presigned URL, then PUTs the bytes straight
 * to the bucket. Returns the real file id. Throws an Error whose message can be shown as is, also
 * when `signal` was aborted, so check that first.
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
}): Promise<string> {
  const { file, contentType, durationSeconds, target } = picked;
  const created = await createUpload(companySlug, jobSlug, {
    ...target,
    originalName: file.name,
    contentType,
    sizeBytes: file.size,
    ...(durationSeconds !== undefined && { durationSeconds }),
  }).catch(() => {
    // The action returns API failures, but a dropped connection throws, with the browser's own words.
    throw new Error('The upload could not reach the server.');
  });
  signal.throwIfAborted();
  if (!created.upload) {
    throw new Error(created.formError ?? GENERIC_FAILURE_MESSAGE);
  }
  await putFile({
    url: created.upload.url,
    file,
    contentType: created.upload.contentType,
    onProgress,
    signal,
  });
  return created.upload.fileId;
}
