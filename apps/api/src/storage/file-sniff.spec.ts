import { describe, expect, it } from 'vitest';
import {
  sampleDocx,
  sampleDocxCutInContentTypes,
  sampleJpeg,
  sampleLinuxExecutable,
  samplePdf,
  samplePng,
  sampleSvg,
  sampleWebp,
  sampleWindowsExecutable,
  sampleZip,
} from '../testing/sample-files.js';
import { SNIFF_BYTES, sniffFileType } from './file-sniff.js';

const PDF = 'application/pdf';
const DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

describe('sniffFileType', () => {
  it('recognises a PDF by its bytes', async () => {
    expect(await sniffFileType(samplePdf())).toBe(PDF);
  });

  it('recognises a DOCX by its bytes', async () => {
    expect(await sniffFileType(sampleDocx())).toBe(DOCX);
  });

  it('recognises a DOCX from only the first part of a much bigger file', async () => {
    const whole = sampleDocx({ extraBytes: 3 * SNIFF_BYTES });
    expect(whole.length).toBeGreaterThan(SNIFF_BYTES * 3);

    expect(await sniffFileType(whole.subarray(0, SNIFF_BYTES))).toBe(DOCX);
  });

  it('does not guess DOCX when the slice ends inside [Content_Types].xml', async () => {
    // Why SNIFF_BYTES is generous: file-type needs that whole first entry to call a zip a DOCX.
    expect(await sniffFileType(sampleDocx().subarray(0, 100))).toBe(
      'application/zip',
    );
  });

  it('recognises a DOCX whose [Content_Types].xml sits late only when it gets the whole file', async () => {
    const whole = sampleDocxCutInContentTypes(SNIFF_BYTES);

    expect(await sniffFileType(whole.subarray(0, SNIFF_BYTES))).toBe('application/zip');
    expect(await sniffFileType(whole)).toBe(DOCX);
  });

  it('recognises JPEG, PNG and WebP images by their bytes', async () => {
    expect(await sniffFileType(sampleJpeg())).toBe('image/jpeg');
    expect(await sniffFileType(samplePng())).toBe('image/png');
    expect(await sniffFileType(sampleWebp())).toBe('image/webp');
  });

  it('never calls an SVG an image: it is text that can carry script', async () => {
    expect((await sniffFileType(sampleSvg())) ?? '').not.toMatch(/^image\//);
  });

  it('does not take a plain zip for a DOCX', async () => {
    expect(await sniffFileType(sampleZip())).toBe('application/zip');
    expect(await sniffFileType(sampleZip({ extraBytes: 2 * SNIFF_BYTES }))).toBe('application/zip');
  });

  it('names a Windows program and a Linux program for what they are', async () => {
    expect(await sniffFileType(sampleWindowsExecutable())).toBe(
      'application/x-msdownload',
    );
    expect(await sniffFileType(sampleLinuxExecutable())).toBe(
      'application/x-elf',
    );
  });

  it.each([
    ['a blank line', '\n'],
    ['a Windows blank line', '\r\n'],
    ['spaces and tabs', '  \t '],
  ])('recognises a PDF with %s before its header', async (_name, blank) => {
    expect(await sniffFileType(Buffer.concat([Buffer.from(blank), samplePdf()]))).toBe(PDF);
  });

  it.each([
    ['text', Buffer.from('just some words')],
    ['text that mentions a PDF header', Buffer.from('see %PDF-1.4')],
    ['a PNG', samplePng()],
    ['a DOCX', sampleDocx()],
    ['a Windows program', sampleWindowsExecutable()],
    ['nothing', Buffer.alloc(0)],
  ])('still finds nothing in blank space followed by %s', async (_name, rest) => {
    expect(await sniffFileType(Buffer.concat([Buffer.from('\r\n '), rest]))).toBeNull();
  });

  it('finds nothing in plain text or an empty read', async () => {
    expect(await sniffFileType(Buffer.from('just some words'))).toBeNull();
    expect(await sniffFileType(new Uint8Array(0))).toBeNull();
  });
});
