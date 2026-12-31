import 'server-only';
import { cacheLife, cacheTag, revalidateTag, updateTag } from 'next/cache';
import {
  publicBrandingSchema,
  publicCompanyJobsSchema,
  refreshesPublicPages,
  type CvMode,
  type PublicBranding,
  type PublicCompanyJobs,
  type PublicFormField,
} from '@repo/shared';
import { apiUrl } from './api';

/**
 * Data for the public apply page (/{companySlug}/{jobSlug}). Unlike lib/dal.ts
 * it doesn't depend on who is asking, so it's cached once for every visitor
 * and sent without the session cookie.
 *
 * 'use cache: remote', not plain 'use cache': the plain one lives in memory,
 * and on serverless hosting (Vercel) instances don't share or keep memory, so
 * most visits would miss. On Vercel the remote cache is its Runtime Cache
 * (https://vercel.com/docs/caching/runtime-cache); locally it falls back to memory.
 * Docs: node_modules/next/dist/docs/app/api-reference/directives/use-cache-remote.md
 *
 * What was found is kept for a week ('weeks'), so a visit to an unchanged page doesn't wake the
 * database. Changes made through this app expire the tags right away (refreshAfterCall). A change made
 * outside it shows once someone saves the Job or the Company in the app. "Not found" is kept for an
 * hour ('hours'), because the address may be created later, and so is a full Job, so that a raised
 * Application limit shows soon. One `cacheLife` runs per read: of two, the shorter times would win.
 * Docs: node_modules/next/dist/docs/app/api-reference/functions/cacheLife.md, "Preset cache profiles"
 * and "Conditional cache lifetimes"
 */

export interface PublicJob {
  company: { name: string; slug: string; logoUrl: string | null; brandColor: string | null };
  job: { title: string; description: string | null };
  /**
   * Whether the form asks for a CV (the apply form's first step unless `off`). No upload URLs
   * here: this payload is shared by every visitor; `createUpload` (app/actions/applications.ts)
   * mints one per chosen file.
   */
  cvMode: CvMode;
  /** Retired reject settings of old form versions already removed by the API (toPublicFields). */
  fields: PublicFormField[];
  /** The Job holds as many Applications as it accepts: its page says so instead of showing the form. */
  full: boolean;
}

const jobTag = (companySlug: string, jobSlug: string) => `public-job:${companySlug}/${jobSlug}`;
const companyTag = (companySlug: string) => `public-company:${companySlug}`;
/**
 * The set/titles of a company's open jobs, for the listing page only. Separate
 * from `companyTag` (which every apply page also carries) so a title edit or an
 * open/close busts just the listing, not every apply page of the company.
 */
const companyJobsTag = (companySlug: string) => `public-company-jobs:${companySlug}`;

/** The open job and its published form, or null if it isn't accepting applications. */
export async function getPublicJob(companySlug: string, jobSlug: string): Promise<PublicJob | null> {
  'use cache: remote';
  cacheTag(jobTag(companySlug, jobSlug), companyTag(companySlug));

  const response = await fetch(
    apiUrl(`/api/public/${encodeURIComponent(companySlug)}/${encodeURIComponent(jobSlug)}`),
  );
  if (response.status === 404) {
    cacheLife('hours');
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not load the job (HTTP ${response.status}).`);
  }
  const job = (await response.json()) as PublicJob;
  if (job.full) {
    cacheLife('hours');
  } else {
    cacheLife('weeks');
  }
  return job;
}

/**
 * After a Company was created: someone may have visited its address before, and that "not found" is
 * cached. updateTag only works in Server Actions, which is where all changes happen.
 * Docs: node_modules/next/dist/docs/app/api-reference/functions/updateTag.md
 */
export function expireCompanyPages(companySlug: string) {
  updateTag(companyTag(companySlug));
}

/**
 * After a call to open, close or edit a Job: its apply page and the listing show whether it is open,
 * and its title. `status` is the API's HTTP status, `null` when no reply came back.
 */
export function refreshAfterJobChange(companySlug: string, jobSlug: string, status: number | null) {
  refreshAfterCall(status, [jobTag(companySlug, jobSlug), companyJobsTag(companySlug)]);
}

/** After a call to publish a Job's form, which only the apply page shows. `status` as above. */
export function refreshAfterPublish(companySlug: string, jobSlug: string, status: number | null) {
  refreshAfterCall(status, [jobTag(companySlug, jobSlug)]);
}

/** After a call to save the Company's name, color or logo, which all its public pages show. `status` as above. */
export function refreshAfterCompanyChange(companySlug: string, status: number | null) {
  refreshAfterCall(status, [companyTag(companySlug)]);
}

/**
 * After the API said that a Job is full: its apply page has to say so instead of offering the form. Only
 * for that answer, because anyone can send an application with any address, and nothing else may clear a page.
 *
 * Always the refresh that leaves the person's screen alone (see `refreshAfterCall`): `updateTag` would
 * render the page they are on again, and the person who sent the last Application would read that the
 * Job is full instead of "Application sent".
 */
export function refreshFullJob(companySlug: string, jobSlug: string) {
  refreshBehindTheScreen(jobTag(companySlug, jobSlug));
}

/**
 * `refreshesPublicPages` (@repo/shared) decides whether to refresh; this decides how.
 *
 * `updateTag` also renders the page the person is on again, in the action's own response. With no
 * reply or a 5xx the API may be down, and that render would fail and replace the failure message (and
 * an open form builder) with an error page.
 */
function refreshAfterCall(status: number | null, tags: string[]) {
  if (!refreshesPublicPages(status)) {
    return;
  }
  const apiAnswered = status !== null && status < 500;
  for (const tag of tags) {
    if (apiAnswered) {
      updateTag(tag);
    } else {
      refreshBehindTheScreen(tag);
    }
  }
}

/**
 * A `revalidateTag` whose `expire` isn't 0 leaves the person's screen alone, and nobody is served the
 * old public page for longer than that one second.
 * Docs: node_modules/next/dist/docs/app/api-reference/functions/revalidateTag.md, "Client cache behavior"
 */
function refreshBehindTheScreen(tag: string) {
  revalidateTag(tag, { expire: 1 });
}

/**
 * A company's branding and its open jobs, for the listing page at /{companySlug}.
 * Like getPublicJob it doesn't depend on who's asking, so it's cached once for
 * every visitor with 'use cache: remote' and sent without the session cookie.
 * Tagged for surgical invalidation, with the lifetimes explained at the top.
 * null means no company has that slug (the page shows notFound()); a real
 * company with no open jobs is a non-null result with an empty `jobs` list.
 */
export async function getCompanyJobs(companySlug: string): Promise<PublicCompanyJobs | null> {
  'use cache: remote';
  cacheTag(companyJobsTag(companySlug), companyTag(companySlug));

  const response = await fetch(apiUrl(`/api/public/${encodeURIComponent(companySlug)}`));
  if (response.status === 404) {
    cacheLife('hours');
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not load the company's jobs (HTTP ${response.status}).`);
  }
  cacheLife('weeks');
  // Parse at the trust boundary with the same schema the API shaped its reply
  // with (@repo/shared), so the page works against a checked contract.
  return publicCompanyJobsSchema.parse(await response.json());
}

/**
 * A company's branding only (name, logo, brand color), for the public layout
 * at /{companySlug}/* to theme every page under it with one cheap call — no
 * jobs, no form. Like the others it's visitor-independent, so it's cached once
 * for everyone with 'use cache: remote' and sent without the session cookie.
 *
 * Tagged with `companyTag` (not `companyJobsTag`): branding changes already
 * bust companyTag via refreshAfterCompanyChange from the company-settings
 * actions, so nothing new has to invalidate it. null means no company has that
 * slug — the layout then renders unthemed and lets the page call notFound().
 */
export async function getBranding(companySlug: string): Promise<PublicBranding | null> {
  'use cache: remote';
  cacheTag(companyTag(companySlug));

  const response = await fetch(
    apiUrl(`/api/public/${encodeURIComponent(companySlug)}/branding`),
  );
  if (response.status === 404) {
    cacheLife('hours');
    return null;
  }
  if (!response.ok) {
    throw new Error(`Could not load the company's branding (HTTP ${response.status}).`);
  }
  cacheLife('weeks');
  return publicBrandingSchema.parse(await response.json());
}
