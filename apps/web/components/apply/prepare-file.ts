import {
  contentTypeOf,
  declaredDuration,
  shouldCompressImage,
  type DeclaredFile,
  type FieldError,
} from '@repo/shared';
import { compressImageForUpload } from '@/lib/compress-image';
import { readMediaDuration } from '@/lib/media-duration';

/** A picked file that passed its checks, with what the upload has to declare. */
export interface PreparedFile {
  /** The file to upload: the picked one, or a smaller copy of an image. */
  file: File;
  contentType: string;
  /** Video and audio only. */
  durationSeconds?: number;
  /** The size the applicant picked, when a smaller copy is what is uploaded. */
  reducedFrom?: number;
}

/** The checks that take a moment, so the step can say what it waits for. */
export type PrepareStage = 'compressing' | 'measuring';

/**
 * Checks a picked file and makes it ready to upload, without any request: type, size and length are
 * checked with `check`, and a large image is made smaller. `error` is why it was refused, shown as
 * is. Null when `signal` was aborted: the applicant removed or replaced the file meanwhile.
 */
export async function prepareFile({
  picked,
  check,
  onStage,
  signal,
}: {
  picked: File;
  check: (file: DeclaredFile) => FieldError | null;
  onStage: (stage: PrepareStage) => void;
  signal: AbortSignal;
}): Promise<PreparedFile | { error: string } | null> {
  let file = picked;
  let contentType = contentTypeOf(file);
  let problem = check({ contentType, sizeBytes: file.size });

  // Ticket 08: a large image is shrunk before anything else, so a 12 MB phone photo can still
  // pass a 10 MB limit. Only a wrong type turns it away outright; a size problem is re-checked
  // on the smaller file. The declared size and type are those of the file actually sent.
  if (problem?.path !== 'contentType' && shouldCompressImage({ contentType, sizeBytes: file.size })) {
    onStage('compressing');
    try {
      file = await compressImageForUpload({ file, contentType, signal });
    } catch {
      return null; // Only an abort throws.
    }
    if (signal.aborted) return null;
    contentType = contentTypeOf(file);
    problem = check({ contentType, sizeBytes: file.size });
  }

  // Videos and audio (ticket 09): type and size passed and only the length is missing, so read
  // it from the file actually being sent (`lib/media-duration.ts`) and check again with it.
  let durationSeconds: number | undefined;
  if (problem?.path === 'durationSeconds') {
    onStage('measuring');
    const seconds = await readMediaDuration(file, contentType.startsWith('audio/') ? 'audio' : 'video', signal);
    if (signal.aborted) return null;
    // Unreadable (an unsupported codec, a broken file) is refused: the server cannot re-measure
    // the length, so without it the question's limit could not be applied at all.
    durationSeconds = (seconds !== null ? declaredDuration(seconds) : null) ?? undefined;
    problem = check({ contentType, sizeBytes: file.size, durationSeconds });
  }

  if (problem) return { error: problem.message };
  return { file, contentType, durationSeconds, reducedFrom: file !== picked ? picked.size : undefined };
}
