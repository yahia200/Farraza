import 'server-only';

/**
 * Where people write to Farraza when the Beta is full. A setting, so that it can change without a code
 * change. The pages that show it read it for each request, so a missing one fails there and not in the
 * build (node_modules/next/dist/docs/app/guides/environment-variables.md, "Runtime Environment Variables").
 */
export function contactEmail(): string {
  const email = process.env.CONTACT_EMAIL;
  if (!email) {
    throw new Error('CONTACT_EMAIL is not set. Add it to apps/web/.env.local.');
  }
  return email;
}
