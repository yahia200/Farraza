import { describe, expect, it } from 'vitest';
import { applicationLimitNote } from './application-limit.js';

describe('applicationLimitNote', () => {
  it('says nothing about the limit below 80 Applications', () => {
    expect(applicationLimitNote(0)).toBeNull();
    expect(applicationLimitNote(79)).toBeNull();
  });

  it('says how many of the 100 a Job holds from 80 on', () => {
    expect(applicationLimitNote(80)).toBe('80 of 100 applications');
    expect(applicationLimitNote(87)).toBe('87 of 100 applications');
    expect(applicationLimitNote(100)).toBe('100 of 100 applications');
  });

  it('shows no number above the limit for a Job that went over it', () => {
    expect(applicationLimitNote(101)).toBe('100 of 100 applications');
  });
});
