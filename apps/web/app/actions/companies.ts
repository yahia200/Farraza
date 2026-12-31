'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  BETA_HAS_PLACES,
  checkLogoPick,
  COMPANY_ADDRESS_TAKEN_CODE,
  COMPANY_CREATION_REFUSALS,
  companyAddressQuerySchema,
  contentTypeOf,
  createCompanySchema,
  isCompanyCreationRefusal,
  LOGO_REFUSED_MESSAGE,
  updateCompanySchema,
  type CompanyAddress,
  type CompanyAddressQuery,
  type CreateCompanyInput,
  type UpdateCompanyInput,
} from '@repo/shared';
import { GENERIC_FAILURE_MESSAGE, MAY_HAVE_WORKED_MESSAGE, type ActionFailure } from '@/lib/action-failure';
import { apiFetch, apiFetchOrNoReply, failureFromResponse, readApiError } from '@/lib/api';
import { DASHBOARD_ROUTE } from '@/lib/dashboard-route';
import { expireCompanyPages, refreshAfterCompanyChange } from '@/lib/public-jobs';

/** Company Server Actions: onboarding and the dashboard's settings page. */

export type CreateCompanyFailure = ActionFailure<'name'>;
/** `addressTaken`: someone else has the address since it was shown, and nothing was created. */
export type AddCompanyResult = CreateCompanyFailure & { slug?: string; addressTaken?: boolean };
export type CompanyAddressResult = CreateCompanyFailure & Partial<CompanyAddress>;

/** The web address a company with this name would get, to show before it is created. Reserves nothing. */
export async function findCompanyAddress(input: CompanyAddressQuery): Promise<CompanyAddressResult> {
  const parsed = companyAddressQuerySchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const response = await apiFetch(`/api/company-creation/address?${new URLSearchParams(parsed.data)}`);
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, ['name']);
  }
  const { slug } = (await response.json()) as CompanyAddress;
  return { slug };
}

/** Onboarding: create the company, then go straight to its dashboard. */
export async function createCompany(input: CreateCompanyInput): Promise<AddCompanyResult> {
  const result = await postCompany(input);
  if (!result.slug) {
    return result;
  }
  // redirect() throws, so it stays outside any try/catch.
  redirect(`/dashboard/${result.slug}`);
}

/** "Add company" (step 1 of 2): create it and hand the slug back for step 2. */
export async function addCompany(input: CreateCompanyInput): Promise<AddCompanyResult> {
  return postCompany(input);
}

/** The text of the API's refusal to create a company, undefined for any other error. Not exported, as `postCompany`. */
function refusalText(errorCode: string | undefined): string | undefined {
  return isCompanyCreationRefusal(errorCode) ? COMPANY_CREATION_REFUSALS[errorCode] : undefined;
}

/** Shared by both: not exported, so it is not callable as a Server Action. */
async function postCompany(input: CreateCompanyInput): Promise<AddCompanyResult> {
  // Re-validate: anything can call a Server Action, not only our form.
  const parsed = createCompanySchema.safeParse(input);
  if (!parsed.success) {
    const { name, slug } = z.flattenError(parsed.error).fieldErrors;
    return { fieldErrors: name && { name }, formError: slug?.[0] };
  }

  const response = await apiFetch('/api/companies', {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.status >= 500) {
    // A gateway's timeout, say, can hide a company that was created: trying again would then be refused.
    return { formError: MAY_HAVE_WORKED_MESSAGE };
  }
  if (!response.ok) {
    const { errorCode } = await readApiError(response.clone());
    const refusal = refusalText(errorCode);
    if (refusal) {
      // Something changed since the page asked (another tab, or a company whose reply was lost). Draw
      // it again, so it says why instead of offering the form, or leads on to the dashboard.
      revalidatePath(DASHBOARD_ROUTE, 'layout');
      return { formError: refusal };
    }
    if (errorCode === COMPANY_ADDRESS_TAKEN_CODE) {
      return { addressTaken: true };
    }
    return failureFromResponse(response, ['name']);
  }

  const { slug } = (await response.json()) as { slug: string };
  // The cached company list (lib/dal.ts) is now out of date.
  revalidatePath(DASHBOARD_ROUTE, 'layout');
  // Someone may have visited /{slug} before the company existed; drop that cached "not found".
  expireCompanyPages(slug);
  return { slug };
}

/**
 * Joining the waiting list, or finding out that they are on it already: the API answers both the same,
 * so trying again after a lost reply is safe. Success has nothing to return: the page is drawn again
 * and says it.
 */
export async function joinWaitingList(): Promise<ActionFailure<never>> {
  const response = await apiFetch('/api/waiting-list', { method: 'POST' });
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (response.ok) {
    revalidatePath(DASHBOARD_ROUTE, 'layout');
    return {};
  }
  const { errorCode } = await readApiError(response.clone());
  const reason = errorCode === BETA_HAS_PLACES.code ? BETA_HAS_PLACES.message : refusalText(errorCode);
  if (reason) {
    // Something changed since the page asked: a place came free, or another tab created a company.
    // Drawn again, the page shows the form or the reason in place of the button.
    revalidatePath(DASHBOARD_ROUTE, 'layout');
    return { formError: reason };
  }
  return failureFromResponse(response, []);
}

/**
 * For people waiting to be added by an admin. Asks the API directly rather
 * than the private cache, which could still hold the old, empty list.
 */
export async function checkMembership(): Promise<{ message: string }> {
  const response = await apiFetch('/api/companies');
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return { message: GENERIC_FAILURE_MESSAGE };
  }

  const companies = (await response.json()) as unknown[];
  if (companies.length === 0) {
    return { message: "You haven't been added to a company yet. Check again once your admin has added you." };
  }

  revalidatePath(DASHBOARD_ROUTE, 'layout');
  redirect('/dashboard');
}

const SETTINGS_FIELDS = ['name', 'logoUrl', 'brandColor'] as const;

export type CompanySettingsResult = ActionFailure<(typeof SETTINGS_FIELDS)[number]> & { saved?: boolean };

/**
 * Saves a company's name, link and color. Stays on the page, so success is a result rather than a
 * redirect. A field left out is kept (`changedFields` and `planLogoSave` in @repo/shared decide).
 */
export async function updateCompanySettings(
  slug: string,
  input: UpdateCompanyInput,
): Promise<CompanySettingsResult> {
  const parsed = updateCompanySchema.safeParse(input);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const response = await apiFetchOrNoReply(`/api/companies/${encodeURIComponent(slug)}`, {
    method: 'PATCH',
    body: JSON.stringify(parsed.data),
  });
  // Before looking at the outcome: the save can have happened behind a lost reply or a 5xx.
  refreshAfterCompanyChange(slug, response?.status ?? null);
  if (!response) {
    return { formError: MAY_HAVE_WORKED_MESSAGE };
  }
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    return failureFromResponse(response, SETTINGS_FIELDS, {
      403: () => ({ formError: 'Only owners and admins can change company settings.' }),
    });
  }

  // The sidebar's company list (lib/dal.ts) shows the name, logo and color.
  revalidatePath(DASHBOARD_ROUTE, 'layout');
  return { saved: true };
}

export type CompanyLogoResult = ActionFailure<'logoFile'> & { saved?: boolean };

/**
 * Sends the picked image (field `file`) to the API, which checks its bytes and publishes it. The
 * file is under the 1 MB default body limit of a Server Action
 * (node_modules/next/dist/docs/app/api-reference/config/next-config-js/serverActions.md).
 */
export async function uploadCompanyLogo(slug: string, formData: FormData): Promise<CompanyLogoResult> {
  const file = formData.get('file');
  if (!(file instanceof File)) {
    return { fieldErrors: { logoFile: ['Pick an image first.'] } };
  }
  const refusedPick = checkLogoPick({ contentType: contentTypeOf(file), sizeBytes: file.size });
  if (refusedPick) {
    return { fieldErrors: { logoFile: [refusedPick] } };
  }

  const body = new FormData();
  body.set('file', file);
  const response = await apiFetchOrNoReply(`/api/companies/${encodeURIComponent(slug)}/logo`, { method: 'PUT', body });
  // Before looking at the outcome, as in `updateCompanySettings`.
  refreshAfterCompanyChange(slug, response?.status ?? null);
  if (!response) {
    return { formError: MAY_HAVE_WORKED_MESSAGE };
  }
  if (response.status === 401) {
    redirect('/sign-in');
  }
  if (!response.ok) {
    const refused = (message: string) => ({ fieldErrors: { logoFile: [message] } });
    return failureFromResponse(response, ['logoFile'], {
      400: refused,
      413: () => refused(LOGO_REFUSED_MESSAGE),
      403: () => ({ formError: 'Only owners and admins can change company settings.' }),
    });
  }

  // The sidebar's company list (lib/dal.ts) shows the name, logo and color.
  revalidatePath(DASHBOARD_ROUTE, 'layout');
  return { saved: true };
}
