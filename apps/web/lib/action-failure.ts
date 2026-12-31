import { unstable_rethrow } from 'next/navigation';
import type { FieldError } from '@repo/shared';

/** The fallback when a failed request has nothing more specific to tell the user. */
export const GENERIC_FAILURE_MESSAGE = 'Something went wrong. Please try again.';

/**
 * For a call that failed before an answer came back (or, for a create, with a 5xx), when the person
 * should look before trying again: a create (sending it again would make a second Job, or be refused for a company),
 * opening, closing, publishing or editing a Job, and saving a Company's settings or logo. "Reload",
 * because what is on screen can be old.
 */
export const MAY_HAVE_WORKED_MESSAGE =
  'This may have worked. Reload the page and check before you try again.';

/**
 * For the `catch` around a Server Action called from a component: what to tell the user when the call
 * itself failed (offline, or a server error; what the API refuses is returned, not thrown). Next.js's
 * own signals, such as a redirect to sign-in, are thrown on instead, so call it before anything else.
 * A message with other words needs its own `unstable_rethrow(error)` first.
 * Docs: node_modules/next/dist/docs/app/api-reference/functions/unstable_rethrow.md
 */
export function callFailedMessage(error: unknown): string {
  unstable_rethrow(error);
  return 'Check your connection and try again.';
}

/**
 * What a failed Server Action hands back to its form; success redirects
 * instead. `F` is the form's field names. Safe to import from Client Components.
 */
export interface ActionFailure<F extends string> {
  fieldErrors?: Partial<Record<F, string[]>>;
  formError?: string;
}

/**
 * Puts the API's per-field validation errors (400 `errors[]`, see
 * apps/api/src/common/validation-errors.ts) on the form's fields. Errors for
 * anything else, such as unknown keys, become the form-level message.
 */
export function fromValidationErrors<F extends string>(
  errors: readonly FieldError[] | undefined,
  fields: readonly F[],
): ActionFailure<F> | undefined {
  if (!errors?.length) {
    return undefined;
  }
  const failure: ActionFailure<F> = {};
  for (const { path, message } of errors) {
    const field = path.split('.')[0] as F;
    if (fields.includes(field)) {
      failure.fieldErrors ??= {};
      (failure.fieldErrors[field] ??= []).push(message);
    } else {
      failure.formError = message;
    }
  }
  return failure;
}
