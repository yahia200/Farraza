import { describe, expect, it } from 'vitest';
import { shouldReadCvAgain } from './cv-read-retry.js';

describe('shouldReadCvAgain', () => {
  it('reads again when the reader could not be loaded', () => {
    expect(shouldReadCvAgain('reader_not_loaded', false)).toBe(true);
  });

  it('reads again when time ran out', () => {
    expect(shouldReadCvAgain('timed_out', false)).toBe(true);
  });

  it('never reads a CV again that was read', () => {
    expect(shouldReadCvAgain(undefined, false)).toBe(false);
  });

  it('never reads a broken file again', () => {
    expect(shouldReadCvAgain('broken_file', false)).toBe(false);
  });

  it('reads a CV again only once', () => {
    expect(shouldReadCvAgain('reader_not_loaded', true)).toBe(false);
    expect(shouldReadCvAgain('timed_out', true)).toBe(false);
  });
});
