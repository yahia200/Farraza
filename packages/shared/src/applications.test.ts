import { describe, expect, it } from 'vitest';
import { formatNewApplicationsTotal, moveApplicationSchema, submitApplicationSchema } from './applications.js';

const contact = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: '+201001234567',
  answers: {},
};

describe('submitApplicationSchema', () => {
  it('accepts a submit without a CV', () => {
    const result = submitApplicationSchema.safeParse(contact);
    expect(result.success).toBe(true);
  });

  it('carries the CV file id when the applicant uploaded one', () => {
    const cvFileId = '7b2c3a1e-0d1f-4b6a-9c53-2f8e4a1d6b90';
    const result = submitApplicationSchema.safeParse({ ...contact, cvFileId });
    expect(result.success && result.data.cvFileId).toBe(cvFileId);
  });

  it('refuses a CV file id that is not an id', () => {
    const result = submitApplicationSchema.safeParse({ ...contact, cvFileId: 'my-cv.pdf' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['cvFileId']);
  });

  it('still refuses unknown keys', () => {
    expect(submitApplicationSchema.safeParse({ ...contact, resume: 'x' }).success).toBe(false);
  });
});

describe('moveApplicationSchema', () => {
  const stageId = '7b2c3a1e-0d1f-4b6a-9c53-2f8e4a1d6b90';
  const fromStageId = '1f0e9d8c-7b6a-4c5d-8e3f-2a1b0c9d8e7f';

  it('accepts a Move without the Stage the person was looking at', () => {
    expect(moveApplicationSchema.parse({ stageId })).toEqual({ stageId });
  });

  it('carries the Stage the person was looking at', () => {
    expect(moveApplicationSchema.parse({ stageId, fromStageId })).toEqual({ stageId, fromStageId });
  });

  it('refuses a fromStageId that is not an id', () => {
    const result = moveApplicationSchema.safeParse({ stageId, fromStageId: 'Applied' });
    expect(result.error?.issues[0]?.path).toEqual(['fromStageId']);
  });
});

describe('formatNewApplicationsTotal', () => {
  it('shows a total up to 99 as it is', () => {
    expect(formatNewApplicationsTotal(1)).toBe('1');
    expect(formatNewApplicationsTotal(99)).toBe('99');
  });

  it('shows "99+" for 100, where the API stops counting, and for anything above', () => {
    expect(formatNewApplicationsTotal(100)).toBe('99+');
    expect(formatNewApplicationsTotal(250)).toBe('99+');
  });
});
