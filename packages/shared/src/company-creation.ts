import type { MemberRole } from './members.js';

/**
 * Why a User may not create a Company, in the order the API decides, with what to tell them. The
 * keys are the `errorCode` of the API's refusal and the `refusal` of `CompanyCreation`, so the web
 * app matches on them and never on the text. A new reason is a new line here.
 */
export const COMPANY_CREATION_REFUSALS = {
  already_owner: 'Each account can own one company during the beta.',
  email_not_verified: 'Verify your email first.',
} as const;
export type CompanyCreationRefusal = keyof typeof COMPANY_CREATION_REFUSALS;

/** Whether an `errorCode` of the API is one of these refusals. */
export function isCompanyCreationRefusal(code: string | undefined): code is CompanyCreationRefusal {
  return code !== undefined && Object.hasOwn(COMPANY_CREATION_REFUSALS, code);
}

/** The answer of `GET /api/company-creation`: may the caller create a Company, and why not. */
export interface CompanyCreation {
  /** Null when they may. */
  refusal: CompanyCreationRefusal | null;
}

/** Whether someone with these memberships is an Owner. During the Beta, an Owner can't create another Company. */
export function ownsCompany(memberships: readonly { role: MemberRole }[]): boolean {
  return memberships.some(({ role }) => role === 'owner');
}
