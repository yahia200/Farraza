import { describe, expect, it } from 'vitest';
import { changedFields } from './changed-fields.js';

describe('changedFields', () => {
  /** A Job's details form as it loaded. */
  const loaded = { title: 'Cook', description: 'Make lunch.' };

  it('sends only the field that was changed', () => {
    expect(changedFields(loaded, { title: 'Head cook', description: 'Make lunch.' })).toEqual({ title: 'Head cook' });
  });

  it('sends every field that was changed', () => {
    expect(changedFields(loaded, { title: 'Head cook', description: 'Make dinner.' })).toEqual({
      title: 'Head cook',
      description: 'Make dinner.',
    });
  });

  it('sends nothing when nothing was changed, or a value was typed and then restored', () => {
    // The two look the same here: only the values count, not that a field was touched.
    expect(changedFields(loaded, { title: 'Cook', description: 'Make lunch.' })).toEqual({});
  });

  it('sends a cleared description as empty, which is not the same as leaving it out', () => {
    expect(changedFields(loaded, { title: 'Cook', description: '' })).toEqual({ description: '' });
  });

  it('compares with the last save once there was one, so going back to the first value is a change', () => {
    const lastSaved = changedFields(loaded, { title: 'Head cook', description: 'Make lunch.' });
    expect(changedFields({ ...loaded, ...lastSaved }, { title: 'Cook', description: 'Make lunch.' })).toEqual({
      title: 'Cook',
    });
  });

  it('looks only at the fields it is given, so branding can be saved without a company name', () => {
    const company = { name: 'Acme', brandColor: '' };
    expect(changedFields(company, { brandColor: '#1a73e8' })).toEqual({ brandColor: '#1a73e8' });
  });
});
