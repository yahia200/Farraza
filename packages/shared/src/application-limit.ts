/**
 * The Application limit: the most Applications a Job accepts (every status counts). A Job that holds
 * this many is full, which is worked out from the number and never stored: the Job stays open, and a
 * higher limit opens its form again by itself. Apart from `REQUIREMENT_EDIT_LIMIT`, which is the same
 * number only during the Beta.
 */
export const APPLICATION_LIMIT = 100;

/** `errorCode` of the API's 409 for a full Job, so that nobody has to read the message to recognise it. */
export const JOB_FULL_CODE = 'job_full';

/** What an Applicant reads about a full Job: on its page, and at Send when it filled up meanwhile. */
export const JOB_FULL_MESSAGE = "This job isn't taking more applications.";

/** From this many Applications on, a manager is told how close the Job is to the Application limit. */
const LIMIT_NOTE_FROM = 80;

/**
 * What a manager reads on a Job that is nearly full, such as "87 of 100 applications", or null while the
 * limit is far away. Never a number above the limit: a Job can go over it by one or two.
 */
export function applicationLimitNote(held: number): string | null {
  if (held < LIMIT_NOTE_FROM) return null;
  return `${Math.min(held, APPLICATION_LIMIT)} of ${APPLICATION_LIMIT} applications`;
}
