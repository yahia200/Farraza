import { describe, expect, it } from 'vitest';
import { shouldReadCvAgain } from './cv-read-retry.js';

describe('shouldReadCvAgain', () => {
  it('reads again when the reader could not be loaded', () => {
    expect(shouldReadCvAgain('reader_not_loaded', 'send', [])).toBe(true);
    expect(shouldReadCvAgain('reader_not_loaded', 'try_again', [])).toBe(true);
  });

  it('reads again when time ran out', () => {
    expect(shouldReadCvAgain('timed_out', 'send', [])).toBe(true);
    expect(shouldReadCvAgain('timed_out', 'try_again', [])).toBe(true);
  });

  it('never reads a CV again that was read', () => {
    expect(shouldReadCvAgain(undefined, 'send', [])).toBe(false);
    expect(shouldReadCvAgain(undefined, 'try_again', [])).toBe(false);
  });

  it('never reads a broken file again', () => {
    expect(shouldReadCvAgain('broken_file', 'send', [])).toBe(false);
    expect(shouldReadCvAgain('broken_file', 'try_again', [])).toBe(false);
  });

  it('reads again only once at each moment', () => {
    expect(shouldReadCvAgain('timed_out', 'try_again', ['try_again'])).toBe(false);
    expect(shouldReadCvAgain('timed_out', 'send', ['send'])).toBe(false);
  });

  it('still reads again at Send after "Try again" did', () => {
    expect(shouldReadCvAgain('reader_not_loaded', 'send', ['try_again'])).toBe(true);
  });
});
