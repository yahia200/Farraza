import { describe, expect, it } from 'vitest';
import { uploadTotal } from './upload-progress.js';

const MB = 1024 * 1024;

describe('uploadTotal', () => {
  it('adds the files up by size, not by number: 1 MB done of 1, 9 waiting is 10%', () => {
    expect(
      uploadTotal([
        { sizeBytes: 1 * MB, upload: { status: 'done' } },
        { sizeBytes: 9 * MB, upload: { status: 'waiting' } },
      ]),
    ).toEqual({ sentBytes: 1 * MB, totalBytes: 10 * MB, percent: 10 });
  });

  it('counts what was sent of the file that is uploading', () => {
    expect(
      uploadTotal([
        { sizeBytes: 5 * MB, upload: { status: 'done' } },
        { sizeBytes: 15 * MB, upload: { status: 'uploading', sentBytes: 10 * MB } },
      ]),
    ).toEqual({ sentBytes: 15 * MB, totalBytes: 20 * MB, percent: 75 });
  });

  it('counts nothing of a failed file, because all of it has to be sent again', () => {
    expect(
      uploadTotal([
        { sizeBytes: 5 * MB, upload: { status: 'failed', message: 'The upload could not reach the server.' } },
        { sizeBytes: 15 * MB, upload: { status: 'done' } },
      ]).percent,
    ).toBe(75);
  });

  it('is 100% only when everything was sent', () => {
    const almost = { sizeBytes: 1000, upload: { status: 'uploading' as const, sentBytes: 999 } };
    expect(uploadTotal([almost]).percent).toBe(99);
    expect(uploadTotal([{ sizeBytes: 1000, upload: { status: 'done' } }]).percent).toBe(100);
  });

  it('never counts more of a file than its size', () => {
    expect(uploadTotal([{ sizeBytes: 100, upload: { status: 'uploading', sentBytes: 140 } }])).toEqual({
      sentBytes: 100,
      totalBytes: 100,
      percent: 100,
    });
  });

  it('is 0% without files', () => {
    expect(uploadTotal([])).toEqual({ sentBytes: 0, totalBytes: 0, percent: 0 });
  });
});
