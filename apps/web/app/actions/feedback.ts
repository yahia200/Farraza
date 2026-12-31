'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { sendFeedbackSchema, type SendFeedbackInput } from '@repo/shared';
import type { ActionFailure } from '@/lib/action-failure';
import { apiFetch, failureFromResponse } from '@/lib/api';

export type SendFeedbackResult = ActionFailure<'message'> & { ok?: boolean };

/**
 * "Send feedback" (POST /api/feedback). No page shows feedback, so there is nothing to refresh, and
 * sending again after a lost reply at worst stores the same message twice.
 */
export async function sendFeedback(input: SendFeedbackInput): Promise<SendFeedbackResult> {
  const parsed = sendFeedbackSchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const response = await apiFetch('/api/feedback', {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, ['message'], {
      // The limit counts over ten minutes, so the shared "Wait a minute" would be wrong.
      429: () => ({ formError: "You've sent a lot of feedback just now. Try again in a few minutes." }),
    });
  }
  return { ok: true };
}
