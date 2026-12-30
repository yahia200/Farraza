import { CV_PDF_TYPE } from '@repo/shared';
import { fileTypeFromBuffer } from 'file-type';

/**
 * How many leading bytes of an object are read to find out what it really is.
 *
 * `file-type` documents that its buffer "may be a portion of the beginning of a file" and shows a
 * 4100-byte read (apps/api/node_modules/file-type/readme.md, "Node.js"). A PDF needs only its first
 * four bytes. A DOCX is a zip, and `file-type` decides it from `[Content_Types].xml`
 * (source/detectors/zip.js): the entry must lie wholly inside the buffer. If it is cut off, the
 * result is a plain `application/zip`. That entry is usually first and small, but one that lists
 * many parts can take a few KB, so this reads 64 KiB: still one cheap ranged request. Some programs
 * put it later, so a submit looks at the whole file when a zip could still be a DOCX
 * (`ApplicationsService.verifyFiles`).
 */
export const SNIFF_BYTES = 64 * 1024;

/**
 * The MIME type found in a file's leading bytes by magic number, or null when nothing is
 * recognised. This is a hint about the format, not proof that the file is well-formed
 * (file-type's readme says so), and it is what gets stored as the file's type.
 *
 * `file-type` wants `%PDF` at the very first byte, but some programs write a blank line or spaces
 * before it, so those bytes get a second look. Only a PDF is accepted that way: this same check
 * guards company logos, where nothing but an image may pass.
 */
export async function sniffFileType(
  leadingBytes: Uint8Array,
): Promise<string | null> {
  const found = await fileTypeFromBuffer(leadingBytes);
  return found?.mime ?? (isPdfAfterBlankSpace(leadingBytes) ? CV_PDF_TYPE : null);
}

/** Tab, line feed, form feed, carriage return and space. */
const BLANK_BYTES = [0x09, 0x0a, 0x0c, 0x0d, 0x20];
const PDF_HEADER = '%PDF-';

function isPdfAfterBlankSpace(bytes: Uint8Array): boolean {
  const start = bytes.findIndex((byte) => !BLANK_BYTES.includes(byte));
  if (start === -1) return false;
  return String.fromCharCode(...bytes.subarray(start, start + PDF_HEADER.length)) === PDF_HEADER;
}
