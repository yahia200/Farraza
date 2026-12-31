import 'server-only';
import { validateHeaderValue } from 'node:http';
import { cookies, headers } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import type { FieldError } from '@repo/shared';
import { fromValidationErrors, GENERIC_FAILURE_MESSAGE, type ActionFailure } from './action-failure';

/**
 * Talks to the NestJS API from the Next.js server (the "backend for frontend").
 * The browser never calls the API directly, so API_URL stays server-only.
 * See node_modules/next/dist/docs/app/guides/backend-for-frontend.md
 */

/** The API's session cookie (@nestjs/authentication default: `__Host-sid`). */
export const SESSION_COOKIE = '__Host-sid';

/**
 * Whether the request carries a session cookie at all. Without one the API can
 * only answer 401, so the DAL doesn't ask. A stale cookie still counts: only
 * the API knows. The value is checked, not `has()`, because a cookie cleared in
 * this same request reads as an empty string.
 * node_modules/next/dist/docs/app/api-reference/functions/cookies.md
 */
export async function hasSessionCookie(): Promise<boolean> {
  return Boolean((await cookies()).get(SESSION_COOKIE)?.value);
}

/**
 * The API's error body. Validation failures (400) add `errors`, one per
 * invalid field: see apps/api/src/common/validation-errors.ts.
 */
export interface ApiErrorBody {
  statusCode?: number;
  message: string | string[];
  error?: string;
  /**
   * Names one refusal among several with the same status. Which of the two depends on the refusal:
   * `errorCode` for `COMPANY_CREATION_REFUSALS` and the Google sign-in one, `code` for `JOB_FULL_CODE`
   * (all in @repo/shared).
   */
  errorCode?: string;
  code?: string;
  errors?: FieldError[];
}

/** The API's path of one Application, for the signed-in Members of its company. */
export function applicationPath(companySlug: string, jobSlug: string, applicationId: string): string {
  return (
    `/api/companies/${encodeURIComponent(companySlug)}/jobs/${encodeURIComponent(jobSlug)}` +
    `/applications/${encodeURIComponent(applicationId)}`
  );
}

export function apiUrl(path: string): string {
  const base = process.env.API_URL;
  if (!base) {
    throw new Error('API_URL is not set. Add it to apps/web/.env.local.');
  }
  return new URL(path, base).toString();
}

/**
 * Calls the API with the browser's session cookie attached, if there is one.
 * `cache: 'no-store'` because every response here depends on who is asking.
 *
 * It also tells the API who the visitor is, so rate limits count each visitor
 * rather than this server: their address in `x-client-ip`, plus the shared
 * INTERNAL_API_SECRET that makes the API trust it
 * (apps/api/src/common/trusted-client-throttler.guard.ts).
 * The address comes from X-Forwarded-For, which Vercel overwrites with the
 * real client address (https://vercel.com/docs/headers/request-headers) and
 * `next dev` fills from the connection. Elsewhere, only trust it behind a proxy
 * that sets it.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
  /** Other API cookies to forward besides the session, e.g. the OIDC transaction cookie (lib/oidc.ts). */
  { forwardCookies = [] }: { forwardCookies?: readonly string[] } = {},
): Promise<Response> {
  return fetch(apiUrl(path), await requestOptions(init, forwardCookies));
}

/**
 * The most characters of address and headers that `apiFetchOrNoReply` sends. Real calls need a few
 * hundred. Node's server refuses more than 16 KB, sometimes by closing the connection
 * (https://nodejs.org/api/cli.html#--max-http-header-sizesize).
 */
const MAX_HEAD_SIZE = 8 * 1024;

/** What `apiFetch` sends. Throws on a header that `fetch` would refuse, before any call is made. */
async function requestOptions(init: RequestInit, forwardCookies: readonly string[] = []): Promise<RequestInit> {
  const cookieStore = await cookies();
  const clientIp = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim();
  const secret = process.env.INTERNAL_API_SECRET;
  const requestHeaders = new Headers(init.headers);
  // Only the API's own cookies go to the API, never the web app's (like sidebar_state).
  const cookieHeader = [SESSION_COOKIE, ...forwardCookies]
    .map((name) => cookieStore.get(name))
    .filter((cookie) => cookie !== undefined)
    .map(({ name, value }) => `${name}=${value}`)
    .join('; ');
  if (cookieHeader) {
    requestHeaders.set('cookie', cookieHeader);
  }
  if (clientIp && secret) {
    requestHeaders.set('x-client-ip', clientIp);
    requestHeaders.set('x-internal-secret', secret);
  }
  // A FormData body (the logo upload) keeps the header fetch gives it, which names the multipart
  // boundary (https://developer.mozilla.org/docs/Web/API/FormData).
  if (init.body && !(init.body instanceof FormData) && !requestHeaders.has('content-type')) {
    requestHeaders.set('content-type', 'application/json');
  }
  // `Headers` lets some control characters through that `fetch` then refuses. Node's own check has the
  // same rule as `fetch` (https://nodejs.org/api/http.html#httpvalidateheadervaluename-value).
  requestHeaders.forEach((value, name) => validateHeaderValue(name, value));
  return { ...init, headers: requestHeaders, cache: 'no-store' };
}

/**
 * `apiFetch` for a change that may have happened even though no reply came back: `null` instead of a
 * thrown error, so the action can still refresh what the change shows on and return a failure.
 *
 * Only a call that the API could have carried out counts as "no reply"; any other throws. A visitor can
 * send a cookie that can't be a header, or an address so long that the API's server hangs up on it, and
 * would otherwise clear any company's cached public pages with it.
 */
export async function apiFetchOrNoReply(path: string, init: RequestInit = {}): Promise<Response | null> {
  const options = await requestOptions(init);
  let headSize = path.length;
  new Headers(options.headers).forEach((value, name) => (headSize += name.length + value.length));
  if (headSize > MAX_HEAD_SIZE) {
    throw new Error('The address and headers of this call are too long for the API.');
  }
  try {
    return await fetch(apiUrl(path), options);
  } catch (error) {
    unstable_rethrow(error); // Next.js's own signals are not a lost reply
    console.error(`No reply from the API for ${init.method ?? 'GET'} ${path}`, error);
    return null;
  }
}

export async function readApiError(response: Response): Promise<ApiErrorBody> {
  try {
    return (await response.json()) as ApiErrorBody;
  } catch {
    return { statusCode: response.status, message: response.statusText };
  }
}

/**
 * Turns a failed API response into errors for a form with `fields`.
 * `byStatus` handles statuses that mean something specific to one action
 * (for example 409 on sign-up); everything else gets the shared handling.
 */
export async function failureFromResponse<F extends string>(
  response: Response,
  fields: readonly F[],
  byStatus: Partial<Record<number, (message: string) => ActionFailure<F>>> = {},
): Promise<ActionFailure<F>> {
  const body = await readApiError(response);
  const message = Array.isArray(body.message) ? body.message.join(' ') : body.message;

  const specific = byStatus[response.status];
  if (specific) {
    return specific(message);
  }
  switch (response.status) {
    case 400:
      return fromValidationErrors(body.errors, fields) ?? { formError: message };
    case 429: // ThrottlerGuard
      return { formError: 'Too many attempts. Wait a minute and try again.' };
    default:
      return { formError: GENERIC_FAILURE_MESSAGE };
  }
}

/**
 * Copies the API's `Set-Cookie` for the session onto the response to the
 * browser, so the cookie lives on the web app's origin.
 * Only works in a Server Function or Route Handler (cookies().set rule):
 * node_modules/next/dist/docs/app/api-reference/functions/cookies.md
 */
export async function relaySessionCookie(response: Response): Promise<void> {
  const header = response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  if (!header) {
    return;
  }

  const [pair, ...attributes] = header.split(';').map((part) => part.trim());
  const value = decodeURIComponent(pair!.slice(SESSION_COOKIE.length + 1));
  const maxAgeAttr = attributes.find((attr) => attr.toLowerCase().startsWith('max-age='));
  const maxAge = maxAgeAttr ? Number(maxAgeAttr.split('=')[1]) : undefined;

  await setSessionCookie(value, maxAge !== undefined && maxAge > 0 ? maxAge : 0);
}

/** Removes the session cookie from the browser (Max-Age=0). */
export async function clearSessionCookie(): Promise<void> {
  await setSessionCookie('', 0);
}

async function setSessionCookie(value: string, maxAge: number): Promise<void> {
  // `__Host-` cookies must be Secure, Path=/ and have no Domain, or browsers
  // drop them, deletions included, so set every attribute explicitly.
  (await cookies()).set(SESSION_COOKIE, value, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge,
  });
}
