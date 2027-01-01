import { z } from 'zod';

/** The body of `POST /api/feedback`: what someone sends with "Send feedback" in the dashboard. */
export const sendFeedbackSchema = z.strictObject({
  // TODO(human): the rules for both fields, with the text people see when `message` breaks one.
  message: z.string().trim(),
  /** The path of the page they were on, such as `/dashboard/acme/jobs`. The web app fills it in. */
  page: z.string().optional(),
});
export type SendFeedbackInput = z.infer<typeof sendFeedbackSchema>;
