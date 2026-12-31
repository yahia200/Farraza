import 'server-only';

/**
 * Where people write to Farraza, for example with feedback. A setting, so that it can change without a
 * code change. Pages that are prerendered keep the value of the build, so a new one needs a new build
 * (node_modules/next/dist/docs/app/guides/environment-variables.md, "Runtime Environment Variables").
 */
export function contactEmail(): string {
  const email = process.env.CONTACT_EMAIL;
  if (!email) {
    throw new Error('CONTACT_EMAIL is not set. Add it to apps/web/.env.local.');
  }
  return email;
}
