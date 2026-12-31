/**
 * Where signing in leads, by the `next` in `/sign-in?next=`. A fixed list and not a path, so that no link
 * can send someone to another site. Without a known one it is /dashboard, which sends a user without a
 * company to /onboarding.
 */
const DESTINATIONS: Record<string, string> = { 'new-company': '/companies/new' };

export function afterSignIn(next: unknown): string {
  return (typeof next === 'string' && Object.hasOwn(DESTINATIONS, next) && DESTINATIONS[next]) || '/dashboard';
}
