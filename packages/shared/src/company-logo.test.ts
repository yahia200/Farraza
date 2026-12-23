import { describe, expect, it } from 'vitest';
import {
  checkLogoPick,
  companyLogo,
  companyLogoKey,
  LOGO_MAX_PICK_BYTES,
  LOGO_MAX_UPLOAD_BYTES,
  planLogoSave,
} from './company-logo.js';

const companyId = '0b1a6c7e-1111-4a2b-8c3d-000000000001';
const publicUrl = 'https://logos.example.com/public';

describe('companyLogo', () => {
  it('builds the address of an uploaded logo, with the upload time so each upload is a new URL', () => {
    expect(
      companyLogo({ publicUrl, companyId, logoUrl: null, logoUploadedAt: new Date('2026-01-01T00:00:00.000Z') }),
    ).toEqual({
      logoUrl: `https://logos.example.com/public/${companyId}/logo?v=1767225600000`,
      logoSource: 'upload',
    });
  });

  it('does not double the slash when the setting ends with one', () => {
    const { logoUrl } = companyLogo({ publicUrl: `${publicUrl}/`, companyId, logoUrl: null, logoUploadedAt: new Date(0) });
    expect(logoUrl).toBe(`https://logos.example.com/public/${companyId}/logo?v=0`);
  });

  it('answers a pasted link as it is', () => {
    expect(
      companyLogo({ publicUrl, companyId, logoUrl: 'https://cdn.example/acme.png', logoUploadedAt: null }),
    ).toEqual({ logoUrl: 'https://cdn.example/acme.png', logoSource: 'link' });
  });

  it('answers nothing for a company with no logo', () => {
    expect(companyLogo({ publicUrl, companyId, logoUrl: null, logoUploadedAt: null })).toEqual({
      logoUrl: null,
      logoSource: null,
    });
  });

  it('keeps one object per company', () => {
    expect(companyLogoKey(companyId)).toBe(`${companyId}/logo`);
  });
});

describe('planLogoSave', () => {
  const link = 'https://cdn.example/acme.png';
  /** The form as it loads for each kind of live logo: only a linked one fills the link field. */
  const untouched = {
    'upload or no logo': { loadedLink: '', link: '', hasFile: false, removed: false },
    link: { loadedLink: link, link, hasFile: false, removed: false },
  };

  it.each(Object.entries(untouched))('sends nothing about an untouched logo (%s)', (_name, form) => {
    // Even if the live logo has changed since the form loaded, saving the name must not undo that.
    expect(planLogoSave(form)).toEqual({ upload: false });
  });

  it.each(Object.entries(untouched))('uploads a picked file and sends no link (%s)', (_name, form) => {
    expect(planLogoSave({ ...form, link: '', hasFile: true })).toEqual({ upload: true });
  });

  it.each(Object.entries(untouched))('sends a newly typed link (%s)', (_name, form) => {
    expect(planLogoSave({ ...form, link: 'https://cdn.example/new.png' })).toEqual({
      upload: false,
      logoUrl: 'https://cdn.example/new.png',
    });
  });

  it.each(Object.entries(untouched))('removes the logo after Remove (%s)', (_name, form) => {
    // Sent even when the form saw no logo: one may have been uploaded by a save that half failed.
    expect(planLogoSave({ ...form, link: '', removed: true })).toEqual({ upload: false, logoUrl: null });
  });

  it('removes a linked logo when its link is erased by hand', () => {
    expect(planLogoSave({ ...untouched.link, link: '' })).toEqual({ upload: false, logoUrl: null });
  });
});

describe('checkLogoPick', () => {
  it.each(['image/png', 'image/jpeg', 'image/webp'])('accepts %s', (contentType) => {
    expect(checkLogoPick({ contentType, sizeBytes: 10 })).toBeNull();
  });

  it.each(['image/svg+xml', 'image/gif', 'application/pdf', ''])('refuses %j and says what to pick', (contentType) => {
    expect(checkLogoPick({ contentType, sizeBytes: 10 })).toBe('Pick a PNG, JPEG or WebP image.');
  });

  it('accepts a file of exactly 2 MB and refuses one byte more', () => {
    expect(LOGO_MAX_PICK_BYTES).toBe(2_097_152);
    expect(checkLogoPick({ contentType: 'image/png', sizeBytes: 2_097_152 })).toBeNull();
    expect(checkLogoPick({ contentType: 'image/png', sizeBytes: 2_097_153 })).toBe('Pick an image of 2 MB or less.');
  });

  it('uploads at most 900 KB, under the 1 MB Server Action limit', () => {
    expect(LOGO_MAX_UPLOAD_BYTES).toBe(921_600);
  });
});
