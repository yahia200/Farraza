/**
 * The route of the `(dashboard)` layout, above every signed-in dashboard page. An action that changes
 * the session, a membership, a company or a Job calls `revalidatePath(DASHBOARD_ROUTE, 'layout')`.
 *
 * Never `revalidatePath('/', 'layout')`: `/` is above the public pages too, so one sign-in would make
 * every company's cached public pages ask the API again (A-47). With a type, the path is the route
 * file path, so the group stays in it; without the group it matches nothing and fails silently
 * (node_modules/next/dist/docs/app/api-reference/functions/revalidatePath.md, "Using `revalidatePath`
 * with route groups").
 *
 * `/`, `/onboarding` and `/verify-email` are outside the group and still show the right person: their
 * session reads are kept only in the browser (`'use cache: private'`), and any `revalidatePath` in an
 * action clears that whole browser cache. The same page calls that temporary, so check them again
 * after a Next.js upgrade.
 */
export const DASHBOARD_ROUTE = '/(dashboard)';
