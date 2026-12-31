/**
 * How far the files of an application are while Send uploads them, one after the other. Pure, so it
 * is tested here; the uploading is `apps/web/components/apply/use-file-uploads.ts`.
 */
export type UploadState =
  | { status: 'waiting' }
  | { status: 'uploading'; sentBytes: number }
  | { status: 'done' }
  /** `message` is why, shown as it is. */
  | { status: 'failed'; message: string };

export interface UploadingFile {
  /** Of the file that is really sent: a reduced image is smaller than the picked one. */
  sizeBytes: number;
  upload: UploadState;
}

/**
 * What the bar for all files shows, by size. A failed file counts as nothing sent, because the next
 * try sends all of it again. Rounded down, so 100% means that everything was sent.
 */
export function uploadTotal(files: readonly UploadingFile[]): { sentBytes: number; totalBytes: number; percent: number } {
  let sentBytes = 0;
  let totalBytes = 0;
  for (const { sizeBytes, upload } of files) {
    totalBytes += sizeBytes;
    if (upload.status === 'done') sentBytes += sizeBytes;
    if (upload.status === 'uploading') sentBytes += Math.min(upload.sentBytes, sizeBytes);
  }
  return { sentBytes, totalBytes, percent: totalBytes === 0 ? 0 : Math.floor((sentBytes / totalBytes) * 100) };
}
