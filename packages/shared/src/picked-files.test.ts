import { describe, expect, it } from 'vitest';
import type { PublicFormField } from './answers.js';
import { filesOf, filesToUpload, withRealFileIds } from './picked-files.js';

const question = (key: string, label: string) => ({ key, presetKey: null, label, helpText: null, required: false });
const CERTIFICATE = '11111111-1111-4111-8111-111111111111';
const PORTFOLIO = '22222222-2222-4222-8222-222222222222';
const CITY = '33333333-3333-4333-8333-333333333333';
const file = { kinds: ['document' as const], maxSizeMb: 5, maxDurationSeconds: null };

/** In the order of the form. */
const FIELDS: PublicFormField[] = [
  { ...question(CERTIFICATE, 'Certificate'), type: 'file', config: file },
  { ...question(CITY, 'City'), type: 'short_text', config: { maxLength: 200 } },
  { ...question(PORTFOLIO, 'Portfolio'), type: 'file', config: file },
];

describe('withRealFileIds', () => {
  it('replaces the made-up id of the CV and of each file question', () => {
    const picked = [
      { id: 'made-up-portfolio', fileId: 'real-portfolio' },
      { id: 'made-up-cv', fileId: 'real-cv' },
      { id: 'made-up-certificate', fileId: 'real-certificate' },
    ];
    const answers = { [CERTIFICATE]: 'made-up-certificate', [CITY]: 'Cairo', [PORTFOLIO]: 'made-up-portfolio' };

    expect(withRealFileIds({ cvFileId: 'made-up-cv', answers }, FIELDS, picked)).toEqual({
      ok: true,
      cvFileId: 'real-cv',
      answers: { [CERTIFICATE]: 'real-certificate', [CITY]: 'Cairo', [PORTFOLIO]: 'real-portfolio' },
    });
  });

  it('leaves a form without files as it is', () => {
    const answers = { [CITY]: 'Cairo' };
    expect(withRealFileIds({ answers }, FIELDS, [])).toEqual({ ok: true, cvFileId: undefined, answers });
  });

  it('only touches files: a text that looks like a made-up id stays', () => {
    const answers = { [CITY]: 'made-up-cv' };
    expect(withRealFileIds({ cvFileId: 'made-up-cv', answers }, FIELDS, [{ id: 'made-up-cv', fileId: 'real-cv' }])).toEqual({
      ok: true,
      cvFileId: 'real-cv',
      answers,
    });
  });

  it('refuses a file that is not uploaded yet, and names its step', () => {
    const picked = [
      { id: 'made-up-cv', fileId: 'real-cv' },
      { id: 'made-up-certificate', fileId: null },
    ];
    expect(withRealFileIds({ cvFileId: 'made-up-cv', answers: { [CERTIFICATE]: 'made-up-certificate' } }, FIELDS, picked)).toEqual({
      ok: false,
      errors: [{ path: CERTIFICATE, message: 'Upload this file again.' }],
    });
  });

  it('refuses ids that are not in the list, the CV first and then in the order of the form', () => {
    const answers = { [PORTFOLIO]: 'unknown-portfolio', [CERTIFICATE]: 'unknown-certificate' };
    expect(withRealFileIds({ cvFileId: 'unknown-cv', answers }, FIELDS, [])).toEqual({
      ok: false,
      errors: [
        { path: 'cvFileId', message: 'Upload your CV again.' },
        { path: CERTIFICATE, message: 'Upload this file again.' },
        { path: PORTFOLIO, message: 'Upload this file again.' },
      ],
    });
  });
});

describe('filesOf', () => {
  it('lists every file of the application, uploaded or not: the CV first, then in the order of the form', () => {
    const cv = { id: 'made-up-cv', fileId: 'real-cv' };
    const certificate = { id: 'made-up-certificate', fileId: null };
    const portfolio = { id: 'made-up-portfolio', fileId: 'real-portfolio' };
    const removed = { id: 'made-up-removed', fileId: null };
    const answers = { [PORTFOLIO]: 'made-up-portfolio', [CITY]: 'made-up-removed', [CERTIFICATE]: 'made-up-certificate' };

    expect(filesOf({ cvFileId: 'made-up-cv', answers }, FIELDS, [portfolio, removed, certificate, cv])).toEqual([cv, certificate, portfolio]);
    expect(filesOf({ answers: {} }, FIELDS, [cv])).toEqual([]);
  });
});

describe('filesToUpload', () => {
  const cv = { id: 'made-up-cv', fileId: null };
  const certificate = { id: 'made-up-certificate', fileId: null };
  const portfolio = { id: 'made-up-portfolio', fileId: null };
  const sent = {
    cvFileId: 'made-up-cv',
    answers: { [PORTFOLIO]: 'made-up-portfolio', [CITY]: 'Cairo', [CERTIFICATE]: 'made-up-certificate' },
  };

  it('lists the CV first and then the file questions in the order of the form', () => {
    expect(filesToUpload(sent, FIELDS, [portfolio, certificate, cv])).toEqual([cv, certificate, portfolio]);
  });

  it('leaves out a file that is already uploaded', () => {
    expect(filesToUpload(sent, FIELDS, [{ ...cv, fileId: 'real-cv' }, certificate, portfolio])).toEqual([certificate, portfolio]);
  });

  it('leaves out a picked file that is no longer an answer: removed or replaced', () => {
    const replaced = { id: 'made-up-older-cv', fileId: null };
    expect(filesToUpload({ cvFileId: 'made-up-cv', answers: {} }, FIELDS, [replaced, cv, certificate])).toEqual([cv]);
  });

  it('is empty for a form without files', () => {
    expect(filesToUpload({ answers: { [CITY]: 'made-up-cv' } }, FIELDS, [cv])).toEqual([]);
  });
});
