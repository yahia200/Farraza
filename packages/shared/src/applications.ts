import { z } from 'zod';
import { cvTextSchema } from './cv-text.js';
import { phoneSchema } from './phone.js';

/** Request bodies for applications: the public apply form and the pipeline. */

/** How the New applications can be sorted; without one they are newest first. */
export const newApplicationsSortSchema = z.enum(['job_asc', 'job_desc']);
export type NewApplicationsSort = z.output<typeof newApplicationsSortSchema>;

/** How many New applications the overview lists, and the most that can be asked for at once. */
export const NEW_APPLICATIONS_SHOWN = 10;

/**
 * A Member's New applications are counted no further than this, so a large backlog costs no more
 * to count than a small one. A total below it is exact; this value means "this many or more".
 */
export const NEW_APPLICATIONS_COUNT_LIMIT = 100;

/** The total of New applications as the web shows it: "99+" once counting stopped. */
export function formatNewApplicationsTotal(total: number): string {
  return total < NEW_APPLICATIONS_COUNT_LIMIT ? String(total) : `${NEW_APPLICATIONS_COUNT_LIMIT - 1}+`;
}

export const submitApplicationSchema = z.strictObject({
  name: z
    .string()
    .min(2, { error: 'Name must be at least 2 characters.' })
    .max(100, { error: 'Name must be 100 characters or fewer.' }),
  // Normalize first, then check the format, as the old @Transform + @IsEmail did.
  email: z
    .string()
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .pipe(z.email({ error: 'Enter a valid email address.' })),
  /** Any common format in, E.164 out ("+201001234567"); see phone.ts. */
  phone: phoneSchema,
  /** Checked against the form's fields by `parseAnswers()` in the service. */
  answers: z.record(z.string(), z.unknown(), {
    error: 'Something went wrong sending your answers. Reload the page and try again.',
  }),
  /**
   * The id of the CV the applicant uploaded (a `files` row), if the job's form asks for one.
   * Whether it is missing, allowed or required is the service's call: it needs the form version.
   */
  cvFileId: z.uuid({ error: 'Upload your CV again.' }).optional(),
  /**
   * The text the browser read from the CV, with a status (ADR-0006). Optional and never a reason to
   * refuse a submit: overlong text is cut and the status is recomputed (see cv-text.ts). The
   * service ignores it when the form takes no CV or none was sent.
   */
  cvText: cvTextSchema.optional(),
  /** Set from the link's `utm_source`, not typed by the applicant. */
  source: z.string().max(100).optional(),
  /** Honeypot: hidden in the page, so people leave it empty and bots fill it in. */
  website: z.string().optional(),
});
export type SubmitApplicationInput = z.infer<typeof submitApplicationSchema>;

export const moveApplicationSchema = z.strictObject({
  stageId: z.uuid({ error: 'Choose a stage from this job.' }),
  /**
   * The Stage the person was looking at. The API refuses the Move (409) when the Application is no
   * longer there. Optional: without it, the Move goes ahead from wherever the Application is now.
   */
  fromStageId: z.uuid().optional(),
});
export type MoveApplicationInput = z.infer<typeof moveApplicationSchema>;

/** The end of a review of New applications (POST .../overview/finish-review). */
export const finishReviewSchema = z.strictObject({
  /** The newest Application of the list that was gone through. */
  newestId: z.uuid(),
});
export type FinishReviewInput = z.infer<typeof finishReviewSchema>;

export const createNoteSchema = z.strictObject({
  body: z
    .string()
    .trim()
    .min(1, { error: 'Write something before saving the note.' })
    .max(5000, { error: 'Notes must be 5,000 characters or fewer.' }),
});
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
