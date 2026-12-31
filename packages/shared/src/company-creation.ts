import type { MemberRole } from './members.js';

/**
 * Why a User may not create a Company, in the order the API decides, with what to tell them. The
 * keys are the `errorCode` of the API's refusal and the `refusal` of `CompanyCreation`, so the web
 * app matches on them and never on the text. A new reason is a new line here.
 */
export const COMPANY_CREATION_REFUSALS = {
  already_owner: 'Each account can own one company during the beta.',
  email_not_verified: 'Verify your email first.',
  beta_full: 'The beta is full.',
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
  /** Whether the caller joined the Waiting list, whatever `refusal` says. */
  onWaitingList: boolean;
}

/**
 * The answer of `POST /api/waiting-list`, the same however often the caller joins. `Joined` is a `Date`
 * in the API and the ISO string it becomes in JSON.
 */
export interface WaitingListEntry<Joined = string> {
  joinedAt: Joined;
}

/**
 * The API's 409 for joining the Waiting list while the caller may create a Company: its `errorCode`
 * and its text. Everyone else who can't join gets the refusal from `COMPANY_CREATION_REFUSALS`.
 */
export const BETA_HAS_PLACES = {
  code: 'beta_has_places',
  message: 'The beta still has places. You can create your company now.',
} as const;

/** The answer of `GET /api/company-creation/address`: a free web address for a name. Nothing is reserved. */
export interface CompanyAddress {
  slug: string;
}

/**
 * `errorCode` of the API's 409 when someone else took the web address first. Not one of
 * `COMPANY_CREATION_REFUSALS`: the User may create a Company, only not at this address.
 */
export const COMPANY_ADDRESS_TAKEN_CODE = 'address_taken';

/** Whether someone with these memberships is an Owner. During the Beta, an Owner can't create another Company. */
export function ownsCompany(memberships: readonly { role: MemberRole }[]): boolean {
  return memberships.some(({ role }) => role === 'owner');
}
