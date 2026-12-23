import {
  checkLogoPick,
  contentTypeOf,
  IMAGE_PNG_QUALITY,
  IMAGE_QUALITY,
  LOGO_MAX_DIMENSION,
  LOGO_MAX_UPLOAD_BYTES,
  mayBeAnimated,
} from '@repo/shared';

export type PreparedLogo = { file: File } | { error: string };

/**
 * Turns a picked file into the one to upload, or says why it can't be: refused over 2 MB or for
 * the wrong type, otherwise shrunk to at most `LOGO_MAX_DIMENSION` pixels, keeping its type.
 * Not `compressImageForUpload` (compress-image.ts): that is for applicant photos, which skips
 * small files and keeps up to 2560 px.
 *
 * Library facts as in compress-image.ts (`browser-image-compression` 2.0.2 README): the result is
 * a canvas redraw, which also drops the file's metadata, and `useWebWorker: false` avoids loading
 * the worker from a CDN. An animated picture is left as it is (a canvas keeps one frame).
 */
export async function prepareLogo(picked: File): Promise<PreparedLogo> {
  const contentType = contentTypeOf(picked);
  const refused = checkLogoPick({ contentType, sizeBytes: picked.size });
  if (refused) return { error: refused };

  const file = await shrink(picked, contentType);
  if (file.size > LOGO_MAX_UPLOAD_BYTES) {
    return { error: 'This image is still over 900 KB after resizing. Pick a smaller or simpler one.' };
  }
  return { file };
}

/** The shrunk copy, or the picked file when it can't or shouldn't be redrawn. */
async function shrink(picked: File, contentType: string): Promise<File> {
  try {
    if (mayBeAnimated(new Uint8Array(await picked.arrayBuffer()))) return picked;
    const { default: imageCompression } = await import('browser-image-compression');
    const source = picked.type === contentType ? picked : new File([picked], picked.name, { type: contentType });
    const result = await imageCompression(source, {
      maxWidthOrHeight: LOGO_MAX_DIMENSION,
      initialQuality: contentType === 'image/png' ? IMAGE_PNG_QUALITY : IMAGE_QUALITY,
      fileType: contentType,
      useWebWorker: false,
    });
    // A browser that can't encode the type answers with another one (Safari gives PNG for WebP).
    return result.type === contentType ? new File([result], picked.name, { type: contentType }) : picked;
  } catch {
    return picked;
  }
}
